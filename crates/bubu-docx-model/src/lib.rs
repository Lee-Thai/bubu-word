//! Intermediate document model shared by the .docx reader, writer and the editor.
//!
//! Units follow OOXML: lengths are twips (1/20 pt) and font sizes are half-points.
//! Anything the editor cannot edit yet is carried as raw XML in `Opaque` values or in
//! `extra` lists, so saving a document never drops it.

mod image;
mod link;
mod numbering;
mod page;
mod props;
mod shape;
mod table;
mod tabs;
mod text;
mod toc;

use serde::{Deserialize, Serialize};

pub use image::{Crop, Float, FloatAlign, Image, Position, Reference};
pub use link::Link;
pub use numbering::{NumberSuffix, NumberingDef, NumberingLevel};
pub use page::{HeaderFooter, NumberFormat, PageSetup, Pages, Region, Section, SectionStart};
pub use props::{
    Align, LineRule, LineSpacing, ListRef, ParagraphBorder, ParagraphBorders, ParagraphProps,
    RunProps, Style, StyleKind, VertAlign,
};
pub use shape::{Dash, Drawing, Shape, ShapeKind, ShapeText, Stroke, TextAnchor};
pub use table::{
    Border, Borders, CellAlign, CellMargins, CellProps, RowHeight, Table, TableCell, TableProps,
    TableRow, TableStyle,
};
pub use tabs::{TabAlign, TabLeader, TabStop};
pub use toc::Toc;

/// A whole document.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Document {
    pub blocks: Vec<Block>,
    /// Styles with their inheritance already resolved, for display.
    pub styles: Vec<Style>,
    pub table_styles: Vec<TableStyle>,
    pub numbering: Vec<NumberingDef>,
    /// Of the last section. Those before it are in the blocks that end them.
    pub page: PageSetup,
    pub headers: Vec<HeaderFooter>,
    /// Even pages have a header and footer of their own.
    pub even_and_odd: bool,
    /// Older Word files line up the text in tables with the text around them, so the
    /// border stands in the margin.
    pub tables_outdented: bool,
    /// Distance of the tab stops every paragraph has after its own.
    pub default_tab: u32,
    /// Adds the spacing of two paragraphs. Otherwise the larger one counts.
    pub spacing_added: bool,
}

impl Document {
    /// The headers and footers of all sections, in order.
    pub fn all_headers(&self) -> impl Iterator<Item = &HeaderFooter> {
        let inner = self.blocks.iter().filter_map(|block| match block {
            Block::Opaque(o) => o.section.as_deref(),
            _ => None,
        });
        inner.flat_map(|s| &s.headers).chain(&self.headers)
    }

    /// Calls `f` for every paragraph, also inside tables, headers and footers.
    pub fn visit_paragraphs<'a>(&'a self, f: &mut dyn FnMut(&'a Paragraph)) {
        visit_paragraphs(&self.blocks, f);
        for header in self.all_headers() {
            visit_paragraphs(&header.blocks, f);
        }
    }

    /// Calls `f` for every table, also inside other tables, headers and footers.
    pub fn visit_tables<'a>(&'a self, f: &mut dyn FnMut(&'a Table)) {
        let mut visit = |block: &'a Block| {
            if let Block::Table(t) = block {
                f(t);
            }
        };
        visit_blocks(&self.blocks, &mut visit);
        for header in self.all_headers() {
            visit_blocks(&header.blocks, &mut visit);
        }
    }
}

/// Calls `f` for every paragraph in `blocks`, also inside tables and tables of contents.
pub fn visit_paragraphs<'a>(blocks: &'a [Block], f: &mut dyn FnMut(&'a Paragraph)) {
    visit_blocks(blocks, &mut |block| match block {
        Block::Paragraph(p) => f(p),
        Block::Toc(toc) => toc.entries.iter().for_each(&mut *f),
        _ => {}
    });
}

fn visit_blocks<'a>(blocks: &'a [Block], f: &mut dyn FnMut(&'a Block)) {
    for block in blocks {
        f(block);
        if let Block::Table(t) = block {
            for cell in t.rows.iter().flat_map(|r| &r.cells) {
                visit_blocks(&cell.blocks, f);
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Block {
    Paragraph(Paragraph),
    Table(Box<Table>),
    Toc(Toc),
    Opaque(OpaqueBlock),
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Paragraph {
    pub props: ParagraphProps,
    pub content: Vec<Inline>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Inline {
    Text(Run),
    Image(Image),
    Field(Field),
    Opaque(OpaqueInline),
}

/// Text sharing the same character formatting. `\t` is a tab, `\n` a line break and
/// [`PAGE_BREAK`] a page break.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Run {
    pub text: String,
    pub props: RunProps,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link: Option<Box<Link>>,
}

/// A page number or the number of pages.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Field {
    /// The field code, such as ` PAGE   \* MERGEFORMAT `.
    pub code: String,
    pub props: RunProps,
    /// What Word showed last.
    pub text: String,
}

/// Form feed. XML cannot contain it, so it never stands for anything else.
pub const PAGE_BREAK: char = '\u{c}';

/// What an opaque value stands for, so the editor can show a fitting placeholder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OpaqueKind {
    Table,
    Image,
    Link,
    Note,
    /// Section properties that end at the preceding paragraph.
    Section,
    /// Invisible content: bookmarks, field codes, comment anchors.
    Marker,
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OpaqueBlock {
    pub kind: OpaqueKind,
    pub xml: String,
    /// Read-only text, as rows of cells.
    #[serde(default)]
    pub preview: Vec<Vec<String>>,
    /// What a section break says, for the text above it. Its `xml` is empty when it is new,
    /// and then everything else is as in the next section.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub section: Option<Box<Section>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OpaqueInline {
    pub kind: OpaqueKind,
    pub xml: String,
    #[serde(default)]
    pub text: String,
    /// What it looks like, if the editor can draw it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drawing: Option<Box<Drawing>>,
}

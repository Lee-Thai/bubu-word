//! Intermediate document model shared by the .docx reader, writer and the editor.
//!
//! Units follow OOXML: lengths are twips (1/20 pt) and font sizes are half-points.
//! Anything the editor cannot edit yet is carried as raw XML in `Opaque` values or in
//! `extra` lists, so saving a document never drops it.

mod image;
mod link;
mod numbering;
mod props;
mod table;
mod text;

use serde::{Deserialize, Serialize};

pub use image::{Crop, Image};
pub use link::Link;
pub use numbering::{NumberingDef, NumberingLevel};
pub use props::{
    Align, LineRule, LineSpacing, ListRef, ParagraphBorder, ParagraphBorders, ParagraphProps,
    RunProps, Style, StyleKind, VertAlign,
};
pub use table::{
    Border, Borders, CellAlign, CellMargins, CellProps, RowHeight, Table, TableCell, TableProps,
    TableRow, TableStyle,
};

/// A whole document.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Document {
    pub blocks: Vec<Block>,
    /// Styles with their inheritance already resolved, for display.
    pub styles: Vec<Style>,
    pub table_styles: Vec<TableStyle>,
    pub numbering: Vec<NumberingDef>,
    pub page: PageSetup,
    /// Older Word files line up the text in tables with the text around them, so the
    /// border stands in the margin.
    pub tables_outdented: bool,
    /// Adds the spacing of two paragraphs. Otherwise the larger one counts.
    pub spacing_added: bool,
}

impl Document {
    /// Calls `f` for every paragraph, also inside tables.
    pub fn visit_paragraphs<'a>(&'a self, f: &mut dyn FnMut(&'a Paragraph)) {
        visit_blocks(&self.blocks, &mut |block| {
            if let Block::Paragraph(p) = block {
                f(p);
            }
        });
    }

    /// Calls `f` for every table, also inside other tables.
    pub fn visit_tables<'a>(&'a self, f: &mut dyn FnMut(&'a Table)) {
        visit_blocks(&self.blocks, &mut |block| {
            if let Block::Table(t) = block {
                f(t);
            }
        });
    }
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
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OpaqueInline {
    pub kind: OpaqueKind,
    pub xml: String,
    #[serde(default)]
    pub text: String,
}

/// Page size and margins in twips.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PageSetup {
    pub width: u32,
    pub height: u32,
    pub margin_top: u32,
    pub margin_right: u32,
    pub margin_bottom: u32,
    pub margin_left: u32,
}

impl Default for PageSetup {
    /// A4 portrait with 2.54 cm margins.
    fn default() -> Self {
        PageSetup {
            width: 11906,
            height: 16838,
            margin_top: 1440,
            margin_right: 1440,
            margin_bottom: 1440,
            margin_left: 1440,
        }
    }
}

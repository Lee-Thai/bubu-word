//! Intermediate document model shared by the .docx reader, writer and the editor.
//!
//! Units follow OOXML: lengths are twips (1/20 pt) and font sizes are half-points.
//! Anything the editor cannot edit yet is carried as raw XML in `Opaque` values or in
//! `extra` lists, so saving a document never drops it.

mod numbering;
mod props;
mod text;

use serde::{Deserialize, Serialize};

pub use numbering::{NumberingDef, NumberingLevel};
pub use props::{
    Align, LineRule, LineSpacing, ListRef, ParagraphProps, RunProps, Style, StyleKind, VertAlign,
};

/// A whole document.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Document {
    pub blocks: Vec<Block>,
    /// Styles with their inheritance already resolved, for display.
    pub styles: Vec<Style>,
    pub numbering: Vec<NumberingDef>,
    pub page: PageSetup,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Block {
    Paragraph(Paragraph),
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
    Opaque(OpaqueInline),
}

/// Text sharing the same character formatting. `\t` is a tab, `\n` a line break.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Run {
    pub text: String,
    pub props: RunProps,
}

/// What an opaque value stands for, so the editor can show a fitting placeholder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OpaqueKind {
    Table,
    Image,
    Link,
    Note,
    PageBreak,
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

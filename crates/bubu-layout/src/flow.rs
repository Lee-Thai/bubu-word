use serde::{Deserialize, Serialize};

/// A measured document.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Flow {
    /// Room for text on the first page, which can have a taller header.
    pub first_height: f64,
    /// Room for text on all other pages.
    pub height: f64,
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Block {
    Paragraph(Paragraph),
    Table(Table),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Paragraph {
    /// Space above, as far as the paragraph before does not cover it.
    pub before: f64,
    pub after: f64,
    /// Heights of the lines. Page breaks inside of the paragraph divide them into parts.
    /// The last part is empty when the paragraph ends with a page break.
    pub parts: Vec<Vec<f64>>,
    pub keep_next: bool,
    pub keep_lines: bool,
    pub page_break_before: bool,
    pub widow_control: bool,
}

impl Default for Paragraph {
    fn default() -> Self {
        Paragraph {
            before: 0.0,
            after: 0.0,
            parts: vec![],
            keep_next: false,
            keep_lines: false,
            page_break_before: false,
            widow_control: true,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Table {
    pub rows: Vec<Row>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Row {
    pub height: f64,
    /// A merged cell reaches into the next row.
    pub joined: bool,
}

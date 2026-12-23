use serde::{Deserialize, Serialize};

/// A measured document.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Flow {
    /// In the order of the document. The first one starts with the first block.
    pub sections: Vec<Section>,
    pub blocks: Vec<Block>,
}

/// Blocks on pages of the same kind.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Section {
    /// Index of its first block.
    pub start: usize,
    /// It goes on below the section before, on the same page.
    pub continuous: bool,
    /// Room for text on the first page, which can have a taller header.
    pub first_height: f64,
    /// Room for text on all other pages.
    pub height: f64,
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
    /// The part of the line at the top that is not in the rows. Parts of a row have it too.
    pub edge: f64,
    /// The same at the bottom. Lines of an odd width are not divided evenly.
    pub below: f64,
    pub rows: Vec<Row>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Row {
    /// Height on the screen. Zero when it is only known from the cells, because the row is
    /// on two pages at the moment.
    pub height: f64,
    /// The height that the document asks for.
    pub min_height: f64,
    /// Repeats on every page, together with all rows above it.
    pub header: bool,
    pub cant_split: bool,
    /// The next row has to start on the same page.
    pub keep_next: bool,
    /// Those that start in this row. A row without any cannot be divided.
    pub cells: Vec<Cell>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Cell {
    /// Number of rows the cell reaches over.
    pub span: usize,
    /// Margins and borders above and below the text.
    pub top: f64,
    pub bottom: f64,
    pub blocks: Vec<Block>,
}

impl Default for Cell {
    fn default() -> Self {
        Cell {
            span: 1,
            top: 0.0,
            bottom: 0.0,
            blocks: vec![],
        }
    }
}

impl Table {
    /// Number of rows that repeat on every page. A table of nothing else has none.
    pub fn header_rows(&self) -> usize {
        let count = self.rows.iter().take_while(|row| row.header).count();
        if count == self.rows.len() {
            0
        } else {
            count
        }
    }
}

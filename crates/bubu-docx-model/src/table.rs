//! Tables. Merged cells are one cell with spans, as in HTML; .docx repeats them per row.

use serde::{Deserialize, Serialize};

use crate::{Align, Block, ParagraphProps, RunProps};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Table {
    pub props: TableProps,
    /// Column widths in twips.
    pub grid: Vec<u32>,
    pub rows: Vec<TableRow>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TableProps {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<Align>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub indent: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub borders: Option<Borders>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cell_margins: Option<CellMargins>,
    /// Raw `w:tblPr` children. A fixed total width is left out: it is the sum of the grid.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct TableRow {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<RowHeight>,
    /// Repeats at the top of every page the table is on, when all rows above it do too.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub header: bool,
    /// Stays on one page.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub cant_split: bool,
    pub cells: Vec<TableCell>,
    /// Raw `w:trPr` children, and `w:tblPrEx`.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct RowHeight {
    pub value: u32,
    /// Content that does not fit is cut off.
    pub exact: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct TableCell {
    pub props: CellProps,
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CellProps {
    pub col_span: u32,
    pub row_span: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub borders: Option<Borders>,
    /// Background color as `RRGGBB`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shading: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub v_align: Option<CellAlign>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub margins: Option<CellMargins>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<String>,
}

impl Default for CellProps {
    fn default() -> Self {
        CellProps {
            col_span: 1,
            row_span: 1,
            borders: None,
            shading: None,
            v_align: None,
            margins: None,
            extra: vec![],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CellAlign {
    Top,
    Center,
    Bottom,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Border {
    /// OOXML border style, such as `single`. `nil` and `none` mean no border.
    pub style: String,
    /// Width in eighths of a point.
    #[serde(default)]
    pub size: u32,
    /// `RRGGBB`, or nothing for automatic.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Borders {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top: Option<Border>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub left: Option<Border>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bottom: Option<Border>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub right: Option<Border>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inside_h: Option<Border>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inside_v: Option<Border>,
    /// Other raw children, such as diagonal lines.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extra: Vec<String>,
}

/// Space between the border and the text, in twips.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CellMargins {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub left: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bottom: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub right: Option<u32>,
}

/// A table style with its inheritance resolved, for display.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TableStyle {
    pub id: String,
    pub name: String,
    pub is_default: bool,
    pub borders: Borders,
    pub cell_margins: CellMargins,
    /// How a paragraph without a style of its own looks inside such a table.
    pub paragraph: ParagraphProps,
    pub run: RunProps,
}

macro_rules! inherit {
    ($self:ident, $base:ident, $($field:ident),+) => {
        $(if $self.$field.is_none() { $self.$field = $base.$field.clone(); })+
    };
}

impl Borders {
    /// Fills unset values from `base`.
    pub fn inherit(&mut self, base: &Borders) {
        inherit!(self, base, top, left, bottom, right, inside_h, inside_v);
    }
}

impl CellMargins {
    /// Fills unset values from `base`.
    pub fn inherit(&mut self, base: &CellMargins) {
        inherit!(self, base, top, left, bottom, right);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rows_have_the_names_the_window_uses() {
        let row = TableRow {
            header: true,
            cant_split: true,
            ..TableRow::default()
        };
        let json = serde_json::to_value(&row).unwrap();
        assert_eq!(json["header"], true);
        assert_eq!(json["cantSplit"], true);
        assert_eq!(serde_json::from_value::<TableRow>(json).unwrap(), row);
    }
}

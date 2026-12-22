use serde::{Deserialize, Serialize};

use crate::Block;

/// Paper, margins and page numbers. Lengths are twips.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PageSetup {
    pub width: u32,
    pub height: u32,
    pub margin_top: u32,
    pub margin_right: u32,
    pub margin_bottom: u32,
    pub margin_left: u32,
    /// Room for the binding, next to the left margin.
    pub gutter: u32,
    /// From the edge of the paper to the header and to the footer.
    pub header_distance: u32,
    pub footer_distance: u32,
    /// The first page has a header and footer of its own.
    pub title_page: bool,
    /// Number of the first page, unless it is 1.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub number_start: Option<u32>,
    pub number_format: NumberFormat,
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
            gutter: 0,
            header_distance: 708,
            footer_distance: 708,
            title_page: false,
            number_start: None,
            number_format: NumberFormat::Decimal,
        }
    }
}

/// How page numbers look. The rare other formats are shown as decimal.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NumberFormat {
    #[default]
    Decimal,
    LowerRoman,
    UpperRoman,
    LowerLetter,
    UpperLetter,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Region {
    Header,
    Footer,
}

/// The pages a header or footer is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Pages {
    Default,
    /// Counts only together with [`PageSetup::title_page`].
    First,
    /// Counts only together with `Document::even_and_odd`.
    Even,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HeaderFooter {
    pub region: Region,
    pub pages: Pages,
    pub blocks: Vec<Block>,
}

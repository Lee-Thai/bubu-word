use serde::{Deserialize, Serialize};

use crate::Paragraph;

/// A table of contents.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Toc {
    /// The field code, such as ` TOC \o "1-3" \h \z \u `.
    pub code: String,
    /// Raw `w:sdtPr` of the container Word puts its ready-made tables of contents into.
    /// The title stands in front, as a normal paragraph.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sdt: Option<String>,
    /// The text of a heading, a tab and its page. All of it links to the bookmark of the
    /// heading.
    pub entries: Vec<Paragraph>,
}

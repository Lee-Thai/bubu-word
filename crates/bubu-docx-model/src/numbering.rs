use serde::{Deserialize, Serialize};

use crate::{Align, RunProps, TabStop};

/// One list definition (`w:num` together with its `w:abstractNum`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NumberingDef {
    pub num_id: u32,
    /// Lists sharing an abstract definition continue each other's numbers.
    pub abstract_id: u32,
    /// Whether the list restarts its numbers instead of continuing.
    pub restart: bool,
    pub levels: Vec<NumberingLevel>,
    /// Created in the editor, so the writer has to add it to the file.
    #[serde(default)]
    pub added: bool,
}

/// What stands between a number and the text.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NumberSuffix {
    #[default]
    Tab,
    Space,
    Nothing,
}

/// The writer only knows levels created in the editor, which have the defaults for
/// everything after the indents.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NumberingLevel {
    /// OOXML number format: `decimal`, `bullet`, `lowerLetter`...
    pub format: String,
    /// Pattern such as `%1.` or the bullet character.
    pub text: String,
    pub start: u32,
    pub indent_left: i32,
    pub indent_first: i32,
    pub suffix: NumberSuffix,
    /// Which part of the number stands at the start of the line. Nothing for the left end.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<Align>,
    /// Stops for the tab after the number, next to those of the paragraph.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tabs: Vec<TabStop>,
    /// Formatting of the number. Covers that of the paragraph mark.
    pub run: RunProps,
}

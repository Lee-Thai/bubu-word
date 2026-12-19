use serde::{Deserialize, Serialize};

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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NumberingLevel {
    /// OOXML number format: `decimal`, `bullet`, `lowerLetter`...
    pub format: String,
    /// Pattern such as `%1.` or the bullet character.
    pub text: String,
    pub start: u32,
    pub indent_left: i32,
    pub indent_first: i32,
}

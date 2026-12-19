use serde::{Deserialize, Serialize};

/// A picture standing in the text like a letter.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Image {
    /// Path of the picture inside the package, such as `word/media/image1.png`.
    pub id: String,
    /// Size of the visible part in EMU. 1 inch is 914400 EMU.
    pub width: u32,
    pub height: u32,
    #[serde(skip_serializing_if = "Crop::is_none")]
    pub crop: Crop,
    /// The run it came from. Keeps effects and descriptions the editor does not know.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub xml: String,
}

/// What is cut off at each side, in 1/1000 percent of the whole picture. Negative values
/// add empty space.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Crop {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Crop {
    pub fn is_none(&self) -> bool {
        *self == Crop::default()
    }
}

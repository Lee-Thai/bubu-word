use serde::{Deserialize, Serialize};

/// A picture. It stands in the text like a letter, or freely on the page.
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
    /// Where it is when it does not stand in the text.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub float: Option<Float>,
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

/// The place of a picture in front of or behind the text. The text does not move for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Float {
    pub behind: bool,
    /// Pictures with a higher number cover the others.
    pub order: u32,
    pub x: Position,
    pub y: Position,
}

/// A distance from something in EMU, or an alignment to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Position {
    pub from: Reference,
    #[serde(default)]
    pub offset: i32,
    /// Replaces the offset.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub align: Option<FloatAlign>,
}

macro_rules! names {
    ($(#[$doc:meta])* $type:ident { $($variant:ident = $name:literal,)* }) => {
        $(#[$doc])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase")]
        pub enum $type { $($variant,)* }

        impl $type {
            /// The name in .docx files.
            pub fn name(self) -> &'static str {
                match self { $($type::$variant => $name,)* }
            }

            pub fn from_name(name: &str) -> Option<Self> {
                match name { $($name => Some($type::$variant),)* _ => None }
            }
        }
    };
}

names! {
    /// What a position counts from. Some are only for one direction.
    Reference {
        Page = "page",
        Margin = "margin",
        Column = "column",
        Character = "character",
        Paragraph = "paragraph",
        Line = "line",
        LeftMargin = "leftMargin",
        RightMargin = "rightMargin",
        TopMargin = "topMargin",
        BottomMargin = "bottomMargin",
        InsideMargin = "insideMargin",
        OutsideMargin = "outsideMargin",
    }
}

names! {
    FloatAlign {
        Left = "left",
        Right = "right",
        Top = "top",
        Bottom = "bottom",
        Center = "center",
        Inside = "inside",
        Outside = "outside",
    }
}

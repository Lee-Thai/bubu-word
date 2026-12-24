use serde::{Deserialize, Serialize};

use crate::{Block, Float};

/// Lines and boxes drawn in Word. The editor only shows them, and saving writes the XML
/// they were read from. All lengths are in EMU.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Drawing {
    pub width: u32,
    pub height: u32,
    /// Where it is when it does not stand in the text.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub float: Option<Float>,
    /// From the lowest to the one that covers all others.
    pub shapes: Vec<Shape>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ShapeKind {
    Line,
    Rect,
    RoundRect,
    Ellipse,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shape {
    pub kind: ShapeKind,
    /// From the corner of the drawing. A line starts here.
    pub x: i32,
    pub y: i32,
    /// Negative for lines that go to the left or up.
    pub width: i32,
    pub height: i32,
    /// Clockwise, in 1/60000 of a degree.
    #[serde(default)]
    pub rotation: i32,
    /// `RRGGBB`. Nothing for a transparent one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fill: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stroke: Option<Stroke>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<ShapeText>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Stroke {
    /// `RRGGBB`.
    pub color: String,
    pub width: u32,
    pub dash: Dash,
    pub start_arrow: bool,
    pub end_arrow: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Dash {
    #[default]
    Solid,
    Dot,
    Dash,
    DashDot,
}

/// The text in a box.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ShapeText {
    pub blocks: Vec<Block>,
    /// Space between the border and the text: left, top, right, bottom.
    pub insets: [i32; 4],
    pub anchor: TextAnchor,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TextAnchor {
    #[default]
    Top,
    Center,
    Bottom,
}

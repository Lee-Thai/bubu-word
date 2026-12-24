//! Lines, boxes and groups of them, as far as the editor can show them.

pub mod color;
mod drawing;
mod vml;

use bubu_docx_model::{Drawing, Float, Shape, ShapeKind, ShapeText, TextAnchor};

use super::body::read_blocks;
use super::Context;
use crate::xml::Element;

/// The drawing of a run. Nothing if a part of it could not be shown.
pub fn read(run: &Element, context: &Context) -> Option<Drawing> {
    run.elements().find_map(|e| match e.name.as_str() {
        "w:drawing" => drawing::read(e, context),
        "w:pict" => vml::read(e, context),
        // The same twice, for new and for old versions of Word.
        "mc:AlternateContent" => {
            let mut parts = e.elements().flat_map(Element::elements);
            parts.find_map(|part| match part.name.as_str() {
                "w:drawing" => drawing::read(part, context),
                "w:pict" => vml::read(part, context),
                _ => None,
            })
        }
        _ => None,
    })
}

/// The text does not flow around anything here. A line hardly needs it, but a box would
/// cover the text, so that one gets a place in the text instead.
fn free(float: Option<Float>, wrapped: bool, shapes: &[Shape]) -> Option<Float> {
    float.filter(|_| !wrapped || shapes.iter().all(|s| s.kind == ShapeKind::Line))
}

fn text(content: &Element, insets: [i32; 4], anchor: TextAnchor, context: &Context) -> ShapeText {
    ShapeText {
        blocks: read_blocks(content, context),
        insets,
        anchor,
    }
}

/// How the coordinates inside a group become lengths in the drawing.
#[derive(Clone, Copy)]
struct Space {
    origin: (f64, f64),
    scale: (f64, f64),
}

impl Space {
    /// `from` and `size` describe the inside of a group that covers `area`.
    fn new(area: Area, from: (f64, f64), size: (f64, f64)) -> Space {
        let scale = |outer: f64, inner: f64| if inner == 0.0 { 1.0 } else { outer / inner };
        let scale = (scale(area.width, size.0), scale(area.height, size.1));
        Space {
            origin: (area.x - from.0 * scale.0, area.y - from.1 * scale.1),
            scale,
        }
    }

    fn area(&self, inner: Area) -> Area {
        Area {
            x: self.origin.0 + inner.x * self.scale.0,
            y: self.origin.1 + inner.y * self.scale.1,
            width: inner.width * self.scale.0,
            height: inner.height * self.scale.1,
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
struct Area {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

impl Area {
    /// The same line from its other end in one or both directions.
    fn flipped(self, across: bool, down: bool) -> Area {
        let flip = |on, start: f64, size: f64| {
            if on {
                (start + size, -size)
            } else {
                (start, size)
            }
        };
        let (x, width) = flip(across, self.x, self.width);
        let (y, height) = flip(down, self.y, self.height);
        Area {
            x,
            y,
            width,
            height,
        }
    }

    fn shape(self, kind: ShapeKind) -> Shape {
        let round = |n: f64| n.round() as i32;
        Shape {
            kind,
            x: round(self.x),
            y: round(self.y),
            width: round(self.width),
            height: round(self.height),
            rotation: 0,
            fill: None,
            stroke: None,
            text: None,
        }
    }
}

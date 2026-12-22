use bubu_docx_model::{Float, FloatAlign, Reference};
use serde::Deserialize;

/// A rectangle on the page.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub struct Area {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}

/// What is around the place in the text that a picture belongs to.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Surroundings {
    /// The paper.
    pub page: Area,
    /// The room between the margins.
    pub text: Area,
    /// The room for text in the table cell, if it is in one.
    pub cell: Option<Area>,
    /// The first page is odd.
    pub odd: bool,
    /// Top of the paragraph on this page, with the space before it.
    pub paragraph: f64,
    pub line_top: f64,
    pub line_bottom: f64,
    /// Left edge of the next character.
    pub character: f64,
}

/// A picture that stands freely on the page.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Floating {
    pub width: f64,
    pub height: f64,
    pub float: Float,
    pub around: Surroundings,
    /// Length of one EMU in the unit of everything else.
    pub emu: f64,
}

/// Left and top edge of a picture. As in Word, it may be partly or wholly off the paper.
pub fn place(floating: &Floating) -> (f64, f64) {
    let Floating {
        width,
        height,
        float,
        around,
        emu,
    } = floating;
    let along = |(start, end): (f64, f64), size: f64, align: Option<FloatAlign>, offset: i32| {
        let end_side = match align {
            None => return start + f64::from(offset) * emu,
            Some(FloatAlign::Center) => return (start + end - size) / 2.0,
            Some(FloatAlign::Left | FloatAlign::Top) => false,
            Some(FloatAlign::Right | FloatAlign::Bottom) => true,
            Some(FloatAlign::Inside) => !around.odd,
            Some(FloatAlign::Outside) => around.odd,
        };
        if end_side {
            end - size
        } else {
            start
        }
    };
    let (x, y) = (&float.x, &float.y);
    // A paragraph has only a top to align to.
    let y_align = y.align.filter(|_| y.from != Reference::Paragraph);
    (
        along(across(around, x.from), *width, x.align, x.offset),
        along(down(around, y.from), *height, y_align, y.offset),
    )
}

/// The range from left to right that a position counts from.
fn across(around: &Surroundings, from: Reference) -> (f64, f64) {
    let Surroundings {
        page, text, cell, ..
    } = around;
    let left_margin = (page.left, text.left);
    let right_margin = (text.right, page.right);
    match (from, cell) {
        (Reference::Character, _) => (around.character, around.character),
        // Inside a table, everything else is about the cell.
        (_, Some(cell)) => (cell.left, cell.right),
        (Reference::Page, _) => (page.left, page.right),
        (Reference::LeftMargin, _) => left_margin,
        (Reference::RightMargin, _) => right_margin,
        (Reference::InsideMargin, _) if around.odd => left_margin,
        (Reference::InsideMargin, _) => right_margin,
        (Reference::OutsideMargin, _) if around.odd => right_margin,
        (Reference::OutsideMargin, _) => left_margin,
        _ => (text.left, text.right),
    }
}

/// The range from top to bottom that a position counts from.
fn down(around: &Surroundings, from: Reference) -> (f64, f64) {
    let Surroundings {
        page, text, cell, ..
    } = around;
    let top_margin = (page.top, text.top);
    let bottom_margin = (text.bottom, page.bottom);
    match (from, cell) {
        (Reference::Paragraph, _) => (around.paragraph, around.paragraph),
        (Reference::Line, _) => (around.line_top, around.line_bottom),
        (_, Some(cell)) => (cell.top, cell.bottom),
        (Reference::Page, _) => (page.top, page.bottom),
        (Reference::TopMargin, _) => top_margin,
        (Reference::BottomMargin, _) => bottom_margin,
        (Reference::InsideMargin, _) if around.odd => top_margin,
        (Reference::InsideMargin, _) => bottom_margin,
        (Reference::OutsideMargin, _) if around.odd => bottom_margin,
        (Reference::OutsideMargin, _) => top_margin,
        _ => (text.top, text.bottom),
    }
}

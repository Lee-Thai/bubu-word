//! Places that Word gives a picture, in points on a page of A4 with margins of 1 inch.

use bubu_docx_model::{Float, FloatAlign, Position, Reference};
use bubu_layout::{place, Area, Floating, Surroundings};
use FloatAlign::{Bottom, Center, Left, Right, Top};
use Reference::*;

const HALF_INCH: i32 = 457_200;
const QUARTER: i32 = 228_600;

fn area(left: f64, top: f64, right: f64, bottom: f64) -> Area {
    Area {
        left,
        top,
        right,
        bottom,
    }
}

/// A picture of 1 by 0.5 inch in the fourth line of the page, after some letters.
fn floating(x: Position, y: Position) -> Floating {
    Floating {
        width: 72.0,
        height: 36.0,
        float: Float {
            behind: false,
            order: 0,
            x,
            y,
        },
        around: Surroundings {
            page: area(0.0, 0.0, 595.3, 841.9),
            text: area(72.0, 72.0, 523.3, 769.9),
            cell: None,
            odd: true,
            paragraph: 113.4,
            line_top: 113.4,
            line_bottom: 127.2,
            character: 109.7,
        },
        emu: 1.0 / 12700.0,
    }
}

fn by(from: Reference, offset: i32) -> Position {
    Position {
        from,
        offset,
        align: None,
    }
}

fn to(from: Reference, align: FloatAlign) -> Position {
    Position {
        from,
        offset: 0,
        align: Some(align),
    }
}

fn close(found: f64, word: f64, what: &str) {
    assert!((found - word).abs() < 0.1, "{what}: {found}, not {word}");
}

#[test]
fn counts_from_the_left_as_word_does() {
    for (from, word) in [
        (Column, 108.0),
        (Margin, 108.0),
        (Page, 36.0),
        (Character, 145.7),
        (LeftMargin, 36.0),
        (RightMargin, 559.3),
        (InsideMargin, 36.0),
    ] {
        let (x, _) = place(&floating(by(from, HALF_INCH), by(Paragraph, 0)));
        close(x, word, from.name());
    }
}

#[test]
fn counts_from_the_top_as_word_does() {
    for (from, word) in [
        (Paragraph, 131.4),
        (Line, 131.4),
        (Margin, 90.0),
        (Page, 18.0),
        (TopMargin, 18.0),
        (BottomMargin, 787.9),
        (InsideMargin, 18.0),
    ] {
        let (_, y) = place(&floating(by(Column, 0), by(from, QUARTER)));
        close(y, word, from.name());
    }
}

#[test]
fn aligns_as_word_does() {
    for (from, places) in [
        (Column, [72.0, 261.65, 451.3]),
        (Page, [0.0, 261.65, 523.3]),
        (LeftMargin, [0.0, 0.0, 0.0]),
        (RightMargin, [523.3, 523.3, 523.3]),
        (Character, [109.7, 73.7, 37.7]),
    ] {
        for (align, word) in [Left, Center, Right].into_iter().zip(places) {
            let (x, _) = place(&floating(to(from, align), by(Paragraph, 0)));
            close(x, word, from.name());
        }
    }
    for (from, places) in [
        (Margin, [72.0, 402.95, 733.9]),
        (Page, [0.0, 402.95, 805.9]),
        // Not below the paragraph, whatever the file says.
        (Paragraph, [113.4, 113.4, 113.4]),
        (Line, [113.4, 102.3, 91.2]),
        (TopMargin, [0.0, 18.0, 36.0]),
        (BottomMargin, [769.9, 787.9, 805.9]),
    ] {
        for (align, word) in [Top, Center, Bottom].into_iter().zip(places) {
            let (_, y) = place(&floating(by(Column, 0), to(from, align)));
            close(y, word, from.name());
        }
    }
}

#[test]
fn even_pages_have_their_inside_on_the_right() {
    let mut even = floating(by(OutsideMargin, HALF_INCH), by(OutsideMargin, QUARTER));
    even.around.odd = false;
    assert_eq!(place(&even), (36.0, 18.0));
    even.float.x = to(Margin, FloatAlign::Inside);
    close(place(&even).0, 451.3, "inside");
}

#[test]
fn a_table_cell_takes_the_place_of_the_page() {
    for from in [Column, Margin, Page, LeftMargin] {
        let mut inside = floating(by(from, HALF_INCH), by(Page, QUARTER));
        inside.around.cell = Some(area(302.4, 113.9, 516.6, 200.0));
        let (x, y) = place(&inside);
        close(x, 338.4, from.name());
        close(y, 131.9, "top");
        inside.float.x = to(from, Right);
        close(place(&inside).0, 444.6, "right");
    }
}

#[test]
fn a_picture_may_leave_the_paper() {
    let (x, y) = place(&floating(by(Column, -1_828_800), by(Page, 10_972_800)));
    assert_eq!((x, y), (-72.0, 864.0));
}

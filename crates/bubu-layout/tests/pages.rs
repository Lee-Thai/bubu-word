use bubu_layout::{paginate, Block, Flow, Page, Paragraph, Row, Section, Start, Table};

const LINE: f64 = 10.0;

/// A page has room for ten lines.
fn flow(blocks: Vec<Block>) -> Flow {
    Flow {
        sections: vec![Section {
            first_height: 100.0,
            height: 100.0,
            ..Section::default()
        }],
        blocks,
    }
}

fn lines(count: usize) -> Paragraph {
    Paragraph {
        parts: vec![vec![LINE; count]],
        ..Paragraph::default()
    }
}

fn text(count: usize) -> Block {
    Block::Paragraph(lines(count))
}

/// A table with rows that cannot be divided.
fn rows(heights: &[f64]) -> Block {
    let row = |&height| Row {
        height,
        ..Row::default()
    };
    Block::Table(Table {
        edge: 0.0,
        below: 0.0,
        rows: heights.iter().map(row).collect(),
    })
}

/// Block and line that every page starts with.
fn starts(blocks: Vec<Block>) -> Vec<(usize, usize)> {
    let pages = paginate(&flow(blocks));
    pages
        .iter()
        .map(|p| (p.start.block, p.start.line))
        .collect()
}

#[test]
fn an_empty_document_has_one_page() {
    let start = Start { block: 0, line: 0 };
    let page = Page {
        section: 0,
        first: true,
        start,
        used: 0.0,
        header: 0.0,
        above: 0.0,
        divided: false,
        cuts: vec![],
    };
    assert_eq!(paginate(&flow(vec![])), [page]);
}

#[test]
fn a_full_page_does_not_start_another() {
    assert_eq!(starts(vec![text(10)]), [(0, 0)]);
    assert_eq!(starts(vec![text(4), text(6)]), [(0, 0)]);
    let rounded = Paragraph {
        parts: vec![vec![10.004; 10]],
        ..Paragraph::default()
    };
    assert_eq!(starts(vec![Block::Paragraph(rounded)]), [(0, 0)]);
}

#[test]
fn long_paragraphs_are_divided() {
    assert_eq!(starts(vec![text(25)]), [(0, 0), (0, 10), (0, 20)]);
    assert_eq!(starts(vec![text(8), text(8)]), [(0, 0), (1, 2)]);
}

#[test]
fn no_line_is_left_alone() {
    // One line would fit below, or one would be left for the next page.
    assert_eq!(starts(vec![text(9), text(5)]), [(0, 0), (1, 0)]);
    assert_eq!(starts(vec![text(6), text(5)]), [(0, 0), (1, 3)]);
    assert_eq!(starts(vec![text(8), text(3)]), [(0, 0), (1, 0)]);
    let free = Paragraph {
        widow_control: false,
        ..lines(5)
    };
    assert_eq!(
        starts(vec![text(9), Block::Paragraph(free)]),
        [(0, 0), (1, 1)]
    );
}

#[test]
fn keeps_paragraphs_together() {
    let heading = || {
        Block::Paragraph(Paragraph {
            keep_next: true,
            ..lines(1)
        })
    };
    // The heading needs two lines of the text below it.
    assert_eq!(starts(vec![text(9), heading(), text(4)]), [(0, 0), (1, 0)]);
    assert_eq!(starts(vec![text(8), heading(), text(4)]), [(0, 0), (1, 0)]);
    assert_eq!(starts(vec![text(7), heading(), text(4)]), [(0, 0), (2, 2)]);
    let table = rows(&[20.0, 20.0]);
    assert_eq!(starts(vec![text(8), heading(), table]), [(0, 0), (1, 0)]);
    let whole = Paragraph {
        keep_lines: true,
        ..lines(5)
    };
    assert_eq!(
        starts(vec![text(6), Block::Paragraph(whole)]),
        [(0, 0), (1, 0)]
    );
}

#[test]
fn what_is_higher_than_a_page_is_divided_anyway() {
    let whole = Paragraph {
        keep_lines: true,
        ..lines(15)
    };
    assert_eq!(starts(vec![Block::Paragraph(whole)]), [(0, 0), (0, 10)]);
    let kept = (0..12).map(|_| {
        Block::Paragraph(Paragraph {
            keep_next: true,
            ..lines(1)
        })
    });
    assert_eq!(starts(kept.collect()), [(0, 0), (10, 0)]);
    let high = rows(&[250.0, 20.0]);
    assert_eq!(starts(vec![text(1), high]), [(0, 0), (1, 0), (1, 1)]);
}

#[test]
fn page_breaks_start_a_page() {
    let broken = |parts: &[usize]| {
        Block::Paragraph(Paragraph {
            parts: parts.iter().map(|&n| vec![LINE; n]).collect(),
            ..Paragraph::default()
        })
    };
    assert_eq!(starts(vec![broken(&[2, 3])]), [(0, 0), (0, 2)]);
    // At the end of a paragraph, the next one starts the page.
    assert_eq!(starts(vec![broken(&[2, 0]), text(1)]), [(0, 0), (1, 0)]);
    assert_eq!(starts(vec![broken(&[2, 0])]), [(0, 0)]);
    // Nothing between two breaks is an empty page.
    assert_eq!(starts(vec![broken(&[1, 0, 1])]), [(0, 0), (0, 1), (0, 1)]);
    assert_eq!(
        starts(vec![broken(&[0, 0]), broken(&[0, 0]), text(1)]),
        [(0, 0), (1, 0), (2, 0)]
    );
    let before = Paragraph {
        page_break_before: true,
        ..lines(1)
    };
    assert_eq!(
        starts(vec![text(1), Block::Paragraph(before.clone())]),
        [(0, 0), (1, 0)]
    );
    // Not twice at the same place.
    assert_eq!(starts(vec![Block::Paragraph(before)]), [(0, 0)]);
}

#[test]
fn no_page_but_the_first_starts_with_space() {
    let spaced = Paragraph {
        before: 15.0,
        after: 5.0,
        ..lines(2)
    };
    let broken = Paragraph {
        page_break_before: true,
        ..spaced.clone()
    };
    let pages = paginate(&flow(vec![
        Block::Paragraph(Paragraph {
            before: 15.0,
            ..lines(8)
        }),
        Block::Paragraph(spaced),
        Block::Paragraph(broken),
    ]));
    let sizes: Vec<_> = pages.iter().map(|p| p.used).collect();
    assert_eq!(sizes, [95.0, 20.0, 20.0]);
}

#[test]
fn space_below_never_starts_a_page() {
    let spaced = Paragraph {
        after: 30.0,
        ..lines(9)
    };
    assert_eq!(starts(vec![Block::Paragraph(spaced)]), [(0, 0)]);
}

#[test]
fn tables_end_between_rows() {
    let table = rows(&[40.0, 40.0, 40.0]);
    assert_eq!(starts(vec![table, text(1)]), [(0, 0), (0, 2)]);
}

#[test]
fn the_first_page_can_have_less_room() {
    let pages = paginate(&Flow {
        sections: vec![Section {
            first_height: 50.0,
            height: 100.0,
            ..Section::default()
        }],
        ..flow(vec![text(20)])
    });
    let starts: Vec<_> = pages.iter().map(|p| p.start.line).collect();
    assert_eq!(starts, [0, 5, 15]);
}

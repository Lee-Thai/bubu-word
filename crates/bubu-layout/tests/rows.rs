//! Tables that go over the end of a page. What is expected here is what Word 16 for Mac did
//! with the same tables: A4 with margins of an inch, Times New Roman 12 and lines of 1pt.

use bubu_layout::{paginate, Block, Cell, Flow, Page, Paragraph, Row, Section, Table};

const LINE: f64 = 13.8;
/// Half of the lines around the table.
const EDGE: f64 = 0.5;
const ROOM: f64 = 697.9;

fn text(count: usize) -> Paragraph {
    Paragraph {
        parts: vec![vec![LINE; count]],
        ..Paragraph::default()
    }
}

fn cell(blocks: Vec<Paragraph>) -> Cell {
    Cell {
        top: 0.5,
        bottom: 0.5,
        blocks: blocks.into_iter().map(Block::Paragraph).collect(),
        ..Cell::default()
    }
}

/// A row of two cells with one paragraph each.
fn row(left: usize, right: usize) -> Row {
    Row {
        cells: vec![cell(vec![text(left)]), cell(vec![text(right)])],
        height: left.max(right) as f64 * LINE + 1.0,
        ..Row::default()
    }
}

fn header() -> Row {
    Row {
        header: true,
        ..row(1, 1)
    }
}

fn whole(row: Row) -> Row {
    Row {
        cant_split: true,
        ..row
    }
}

fn kept(row: Row) -> Row {
    Row {
        keep_next: true,
        ..row
    }
}

fn spanning(rows: usize, lines: usize) -> Cell {
    Cell {
        span: rows,
        ..cell(vec![text(lines)])
    }
}

fn single(cells: Vec<Cell>, height: f64) -> Row {
    Row {
        cells,
        height,
        ..Row::default()
    }
}

/// Pages of a table below some lines of text.
fn below(lines: usize, rows: Vec<Row>) -> Vec<Page> {
    let mut blocks: Vec<_> = (0..lines).map(|_| Block::Paragraph(text(1))).collect();
    blocks.push(Block::Table(Table {
        rows,
        edge: EDGE,
        below: EDGE,
    }));
    paginate(&Flow {
        sections: vec![Section {
            first_height: ROOM,
            height: ROOM,
            ..Section::default()
        }],
        blocks,
    })
}

/// The row that starts every page but the first, and in each cell that goes on there the
/// block and line that do.
fn breaks(pages: &[Page]) -> Vec<(usize, Vec<(usize, usize)>)> {
    let cuts = |p: &Page| p.cuts.iter().map(|c| (c.at.block, c.at.line)).collect();
    let pages = pages.iter().skip(1);
    pages.map(|p| (p.start.line, cuts(p))).collect()
}

#[test]
fn the_header_repeats_on_every_page() {
    let rows = std::iter::once(header()).chain((1..110).map(|_| row(1, 1)));
    let pages = below(2, rows.collect());
    assert_eq!(breaks(&pages), [(45, vec![]), (91, vec![])]);
    assert!((pages[1].header - 14.8).abs() < 0.01);
    assert_eq!(pages[0].header, 0.0);
}

#[test]
fn rows_are_divided_between_lines() {
    let pages = below(40, vec![header(), row(20, 3), row(1, 1)]);
    assert_eq!(breaks(&pages), [(1, vec![(0, 9)])]);
    let cut = pages[1].cuts[0];
    // The text goes on below the header that repeats.
    assert!((cut.top - 15.3).abs() < 0.01);
    assert!((cut.origin - (40.0 * LINE + 15.3 + EDGE)).abs() < 0.01);
    assert!((cut.end - cut.origin - 9.0 * LINE).abs() < 0.01);
    assert!((pages[0].used - cut.end - 0.5 - EDGE).abs() < 0.01);
}

#[test]
fn a_long_row_is_on_many_pages() {
    let pages = below(40, vec![header(), header(), row(70, 3), row(1, 1)]);
    assert_eq!(breaks(&pages), [(2, vec![(0, 8)]), (2, vec![(0, 56)])]);
}

#[test]
fn no_line_is_alone_in_a_cell() {
    let expected = [
        (44, None),
        (45, Some(4)),
        (46, Some(4)),
        (47, Some(3)),
        (48, Some(2)),
    ];
    for (lines, line) in expected {
        let pages = below(lines, vec![row(6, 6)]);
        let cuts = line.map(|line| (0, vec![(0, line), (0, line)]));
        assert_eq!(breaks(&pages), Vec::from_iter(cuts), "{lines}");
    }
    let pages = below(49, vec![row(6, 6)]);
    assert_eq!((pages[1].start.block, pages[1].cuts.len()), (49, 0));
}

#[test]
fn a_row_moves_when_one_of_its_cells_cannot_start() {
    let big = Paragraph {
        parts: vec![vec![46.0; 3]],
        ..Paragraph::default()
    };
    let cells = vec![cell(vec![text(8)]), cell(vec![big])];
    let pages = below(45, vec![single(cells, 139.0)]);
    assert_eq!((pages[1].start.block, pages[1].cuts.len()), (45, 0));
}

#[test]
fn some_rows_stay_in_one_piece() {
    // The header goes along, so that it is not alone.
    for (lines, content) in [(40, row(20, 3)), (47, row(6, 1)), (49, row(1, 1))] {
        let pages = below(lines, vec![header(), whole(content), row(1, 1)]);
        assert_eq!((pages[1].start.block, pages[1].start.line), (lines, 0));
        assert_eq!(pages.len(), 2);
    }
    // There has to be room for the height that the row asks for.
    for (lines, count) in [(42, 2), (45, 10)] {
        let high = Row {
            min_height: 200.0,
            height: 200.0,
            ..row(count, 2)
        };
        let pages = below(lines, vec![high]);
        assert_eq!((pages[1].start.block, pages[1].cuts.len()), (lines, 0));
    }
    let high = Row {
        min_height: 50.0,
        ..row(20, 2)
    };
    assert_eq!(breaks(&below(44, vec![high])), [(0, vec![(0, 6)])]);
}

#[test]
fn a_row_higher_than_a_page_is_divided_after_all() {
    let pages = below(20, vec![header(), whole(row(70, 3)), row(1, 1)]);
    // Word leaves the header alone here, and does not repeat it.
    assert_eq!(pages[1].start.line, 0);
    assert_eq!((pages[2].start.line, pages[2].header), (1, 0.0));
    assert_eq!(pages[3].cuts[0].at.line, 50);

    // Nothing changes once the screen shows it like that.
    let unknown = Row {
        height: 0.0,
        ..whole(row(70, 3))
    };
    assert_eq!(below(20, vec![header(), unknown, row(1, 1)]), pages);
}

#[test]
fn rows_can_be_kept_together() {
    let mut rows: Vec<_> = (0..4).map(|_| kept(row(1, 1))).collect();
    rows.push(whole(row(4, 1)));
    let pages = below(45, rows);
    assert_eq!((pages[1].start.block, pages[1].start.line), (45, 0));
    let mut rows: Vec<_> = (0..4).map(|_| row(1, 1)).collect();
    rows.push(whole(row(4, 1)));
    assert_eq!(breaks(&below(45, rows)), [(4, vec![])]);
}

#[test]
fn a_page_can_end_between_the_rows_of_a_merged_cell() {
    let rows = vec![
        single(vec![spanning(3, 2), cell(vec![text(2)])], 28.6),
        single(vec![cell(vec![text(3)])], 42.4),
        single(vec![cell(vec![text(3)])], 42.4),
        row(1, 1),
    ];
    // All text of the merged cell is above, and the row below starts with its own cell.
    let pages = below(44, rows);
    assert_eq!(breaks(&pages), [(2, vec![(0, 0)])]);
    let cut = pages[1].cuts[0];
    assert_eq!((cut.row, cut.cell), (2, 0));
    assert!(!pages[1].divided);
    assert!((cut.end - pages[0].used - 0.5).abs() < 0.01);
}

#[test]
fn a_merged_cell_can_be_divided() {
    let rows = vec![
        single(vec![spanning(3, 12), cell(vec![text(2)])], 28.6),
        single(vec![cell(vec![text(2)])], 28.6),
        single(vec![cell(vec![text(2)])], 109.4),
        row(1, 1),
    ];
    let pages = below(44, rows);
    assert_eq!(breaks(&pages), [(2, vec![(0, 6)])]);
    assert_eq!((pages[1].cuts[0].row, pages[1].cuts[0].cell), (0, 0));
    assert!(pages[1].divided);
}

#[test]
fn margins_of_cells_are_on_both_pages() {
    let wide = |count: usize| Cell {
        top: 10.5,
        bottom: 10.5,
        ..cell((0..count).map(|_| text(1)).collect())
    };
    let pages = below(42, vec![single(vec![wide(16), wide(2)], 241.8)]);
    assert_eq!(breaks(&pages), [(0, vec![(6, 0)])]);
    assert!((pages[1].cuts[0].top - 10.5).abs() < 0.01);
}

#[test]
fn paragraphs_in_cells_keep_their_space() {
    let spaced = |own| Paragraph {
        before: own,
        after: 10.0,
        ..text(1)
    };
    // The space above and below overlaps, so the first one has more of its own.
    let left = std::iter::once(20.0).chain([10.0; 7]).map(spaced);
    let cells = vec![
        cell(left.collect()),
        cell((0..12).map(|_| text(1)).collect()),
    ];
    let pages = below(42, vec![single(cells, 281.4), row(1, 1)]);
    assert_eq!(breaks(&pages), [(0, vec![(3, 0), (8, 0)])]);
    // Three paragraphs with 20 above and 10 below.
    let cut = pages[1].cuts[0];
    assert!((cut.end - cut.origin - (3.0 * (LINE + 20.0) + 10.0)).abs() < 0.01);
    // What is left on the second page: five with 10 above and below, and another row.
    let rest = 1.0 + 5.0 * (LINE + 20.0) + 14.8;
    assert!((pages[1].used - rest).abs() < 0.01);
}

#[test]
fn heights_of_divided_rows_come_from_their_cells() {
    let unknown = Row {
        height: 0.0,
        ..row(20, 3)
    };
    let known = below(40, vec![header(), row(20, 3), row(1, 1)]);
    assert_eq!(below(40, vec![header(), unknown, row(1, 1)]), known);
}

#[test]
fn odd_tables_do_not_hang() {
    let empty = Row::default();
    let covered = vec![single(vec![spanning(9, 90)], 0.0), empty.clone(), empty];
    assert!(below(49, covered).len() >= 2);
    let headers = vec![header(), header()];
    assert_eq!(below(49, headers)[1].header, 0.0);
    let huge = Cell {
        top: 900.0,
        ..cell(vec![text(3)])
    };
    assert!(below(1, vec![single(vec![huge], 0.0)]).len() < 9);
    let none = Cell::default();
    assert_eq!(below(1, vec![single(vec![none], 0.0)]).len(), 1);
}

#[test]
fn many_small_tables_add_up_to_their_real_height() {
    // A line of 1px is all below the rows on the screen.
    let table = Block::Table(Table {
        rows: vec![row(1, 1)],
        edge: 0.0,
        below: 1.0,
    });
    let blocks = std::iter::repeat_n([table, Block::Paragraph(text(1))], 5);
    let pages = paginate(&Flow {
        sections: vec![Section {
            first_height: ROOM,
            height: ROOM,
            ..Section::default()
        }],
        blocks: blocks.flatten().collect(),
    });
    assert_eq!(pages.len(), 1);
    assert!((pages[0].used - 5.0 * (2.0 * LINE + 2.0)).abs() < 0.01);
}

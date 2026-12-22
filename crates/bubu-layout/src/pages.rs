use serde::{Deserialize, Serialize};

use crate::flow::{Block, Flow, Paragraph, Table};

/// Differences this small only come from rounding.
const SLACK: f64 = 0.1;

/// The first thing on a page.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Start {
    pub block: usize,
    /// Which line of the paragraph or row of the table. Lines are counted across parts.
    pub line: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Page {
    pub start: Start,
    /// From the top of the page to the end of the last line on it.
    pub used: f64,
}

/// Something that cannot be divided: a line of text or a row of a table.
struct Piece {
    at: Start,
    /// Space above it, unless it starts a page.
    before: f64,
    height: f64,
    /// The page may end above it without breaking a rule.
    may_start: bool,
    /// Nothing but a page break lets it stay on the page.
    must_start: bool,
}

/// Divides a document into pages. There is always at least one.
pub fn paginate(flow: &Flow) -> Vec<Page> {
    let pieces = pieces(&flow.blocks);
    let mut pages = Vec::new();
    let mut first = 0;
    loop {
        let room = match pages.len() {
            0 => flow.first_height,
            _ => flow.height,
        };
        // Only the first page starts with space above its text. Word leaves it out
        // everywhere else, even after a page break.
        let above = pieces.first().filter(|_| first == 0);
        let (next, used) = fill(&pieces, first, above.map_or(0.0, |p| p.before), room);
        pages.push(Page {
            start: pieces
                .get(first)
                .map_or(Start { block: 0, line: 0 }, |p| p.at),
            used,
        });
        if next >= pieces.len() {
            return pages;
        }
        first = next;
    }
}

/// Returns the first piece that goes to the next page, and the height of those that stay.
/// `above` is the space above the first one.
fn fill(pieces: &[Piece], first: usize, above: f64, room: f64) -> (usize, f64) {
    let mut y = above + pieces.get(first).map_or(0.0, |p| p.height);
    // The last place where the page may end, with the height above it.
    let mut end = None;
    for (i, piece) in pieces.iter().enumerate().skip(first + 1) {
        if piece.must_start {
            return (i, y);
        }
        if piece.may_start {
            end = Some((i, y));
        }
        if y + piece.before + piece.height > room + SLACK {
            // What is kept together but higher than a page is divided after all.
            return end.unwrap_or((i, y));
        }
        y += piece.before + piece.height;
    }
    (pieces.len(), y)
}

fn pieces(blocks: &[Block]) -> Vec<Piece> {
    let mut out: Vec<Piece> = Vec::new();
    // What the blocks so far leave for the next piece.
    let mut above = Above::default();
    for (block, content) in blocks.iter().enumerate() {
        match content {
            Block::Paragraph(p) => add_lines(p, block, &mut above, &mut out),
            Block::Table(t) => add_rows(t, block, &mut above, &mut out),
        }
    }
    out
}

#[derive(Default)]
struct Above {
    space: f64,
    /// The next piece has to be on the same page.
    kept: bool,
    page_break: bool,
}

fn add_lines(p: &Paragraph, block: usize, above: &mut Above, out: &mut Vec<Piece>) {
    let mut line = 0;
    let parts = p.parts.len();
    for (n, heights) in p.parts.iter().enumerate() {
        // A page between two breaks stays, even without anything on it. Text after the
        // last break is on the next page, but the end of the paragraph alone is not.
        let empty = heights.is_empty();
        if empty && n + 1 == parts && n > 0 {
            above.page_break = true;
            continue;
        }
        let heights: &[f64] = if empty { &[0.0] } else { heights };
        for (i, &height) in heights.iter().enumerate() {
            let left = heights.len() - i;
            let lonely = p.widow_control && (i == 1 || left == 1);
            let first = i == 0;
            let own = if first && n == 0 { p.before } else { 0.0 };
            out.push(Piece {
                at: Start { block, line },
                before: above.space + own,
                height,
                may_start: if first {
                    !above.kept
                } else {
                    !p.keep_lines && !lonely
                },
                must_start: first && (n > 0 || above.page_break || p.page_break_before),
            });
            above.space = 0.0;
            line += usize::from(!empty);
        }
        *above = Above::default();
    }
    above.space += p.after;
    above.kept = p.keep_next && !above.page_break;
}

fn add_rows(table: &Table, block: usize, above: &mut Above, out: &mut Vec<Piece>) {
    let mut joined = false;
    for (line, row) in table.rows.iter().enumerate() {
        let first = line == 0;
        out.push(Piece {
            at: Start { block, line },
            before: if first { above.space } else { 0.0 },
            height: row.height,
            may_start: if first { !above.kept } else { !joined },
            must_start: first && above.page_break,
        });
        joined = row.joined;
    }
    if !table.rows.is_empty() {
        *above = Above::default();
    }
}

use crate::flow::{Block, Paragraph, Table};
use crate::pages::Start;

/// A line of text, or a row of a table.
pub struct Piece {
    pub at: Start,
    /// Space that the block above leaves. It is not there at the top of a page.
    pub after: f64,
    /// Space that belongs to the block itself.
    pub own: f64,
    pub height: f64,
    /// The page may end above it without breaking a rule.
    pub may_start: bool,
    /// Nothing but a page break lets it stay on the page.
    pub must_start: bool,
}

/// Returns the pieces of some blocks, and the space below the last one.
pub fn pieces(blocks: &[Block]) -> (Vec<Piece>, f64) {
    let mut out: Vec<Piece> = Vec::new();
    // What the blocks so far leave for the next piece.
    let mut above = Above::default();
    for (block, content) in blocks.iter().enumerate() {
        match content {
            Block::Paragraph(p) => add_lines(p, block, &mut above, &mut out),
            Block::Table(t) => add_rows(t, block, &mut above, &mut out),
        }
    }
    (out, above.space)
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
            out.push(Piece {
                at: Start { block, line },
                after: above.space,
                own: if first && n == 0 { p.before } else { 0.0 },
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
    let header = table.header_rows();
    // The first row that no merged cell from above reaches into.
    let mut free = 0;
    for (line, row) in table.rows.iter().enumerate() {
        let hidden = line < free && row.cells.is_empty();
        out.push(Piece {
            at: Start { block, line },
            after: above.space,
            own: if line == 0 { table.edge } else { 0.0 },
            height: row.height,
            may_start: !above.kept && !hidden,
            must_start: line == 0 && above.page_break,
        });
        *above = Above {
            // A header is never alone at the end of a page.
            kept: row.keep_next || line < header,
            ..Above::default()
        };
        let reach = row.cells.iter().map(|cell| line + cell.span).max();
        free = free.max(reach.unwrap_or(0));
    }
    above.space = table.below;
}

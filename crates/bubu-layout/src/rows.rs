use crate::flow::{Cell, Table};
use crate::pages::SLACK;
use crate::pieces::{pieces, Piece};

/// A cell that is on the page, or reaches into the next row.
#[derive(Clone)]
pub struct Open {
    pub row: usize,
    /// Index among the cells that start in that row.
    pub cell: usize,
    /// The first piece that is not on an earlier page.
    pub next: usize,
    /// Where the text of the cell starts on this page.
    pub top: f64,
    /// Where it ends, once the page does. The space below a paragraph counts.
    pub end: f64,
    /// Page and place where the text of the cell started at all.
    pub origin: (usize, f64),
}

/// A table with the content of its cells in pieces.
pub struct Rows<'a> {
    pub table: &'a Table,
    /// The pieces of every cell, and the space below them.
    cells: Vec<Vec<(Vec<Piece>, f64)>>,
}

pub enum Placed {
    /// All of the row is on the page, which is used up to here.
    Whole(f64),
    /// Some of it is on the next page.
    Part(f64),
    /// Nothing of it is on the page.
    Not,
}

impl<'a> Rows<'a> {
    pub fn new(table: &'a Table) -> Self {
        let of_cell = |cell: &Cell| pieces(&cell.blocks);
        let of_row = |row: &crate::Row| row.cells.iter().map(of_cell).collect();
        Rows {
            table,
            cells: table.rows.iter().map(of_row).collect(),
        }
    }

    pub fn cell(&self, open: &Open) -> &Cell {
        &self.table.rows[open.row].cells[open.cell]
    }

    /// What comes next in a cell. Nothing when all of it is on earlier pages.
    pub fn next(&self, open: &Open) -> Option<&Piece> {
        self.pieces(open).get(open.next)
    }

    fn pieces(&self, open: &Open) -> &[Piece] {
        &self.cells[open.row][open.cell].0
    }

    /// Whether a cell reaches into the rows from `row` on.
    pub fn reaches(&self, open: &Open, row: usize) -> bool {
        row < self
            .table
            .rows
            .len()
            .min(open.row + self.cell(open).span.max(1))
    }

    /// Height of the rows that repeat at the top of a page starting with `row`.
    pub fn header(&self, row: usize) -> f64 {
        let count = self.table.header_rows();
        let rows = if row >= count { count } else { 0 };
        (0..rows).map(|row| self.height(row)).sum()
    }

    /// Height of a row in one piece, also while the screen shows it on two pages.
    pub fn height(&self, row: usize) -> f64 {
        let mut open = vec![];
        self.start(row, 0.0, 0, &mut open);
        self.bottom(row, 0.0, &open)
    }

    /// Adds the cells that start in a row.
    pub fn start(&self, row: usize, y: f64, page: usize, open: &mut Vec<Open>) {
        for (cell, content) in self.table.rows[row].cells.iter().enumerate() {
            let top = y + content.top;
            open.push(Open {
                row,
                cell,
                next: 0,
                top,
                end: top,
                origin: (page, top),
            });
        }
    }

    /// Whether nothing of a row is on an earlier page.
    fn untouched(&self, row: usize, open: &[Open]) -> bool {
        open.iter().all(|o| o.row != row || o.next == 0)
    }

    /// Where a row ends when all that is left of it stays on the page.
    fn bottom(&self, row: usize, y: f64, open: &[Open]) -> f64 {
        let measured = &self.table.rows[row];
        let mut bottom = y;
        if self.untouched(row, open) {
            bottom += measured.min_height;
            // The screen gives the last row of a merged cell what the others lack. That
            // can be on another page here.
            if open
                .iter()
                .all(|o| o.row == row || self.reaches(o, row + 1))
            {
                bottom = bottom.max(y + measured.height);
            }
        }
        for o in open.iter().filter(|o| !self.reaches(o, row + 1)) {
            let (_, end) = take(self.pieces(o), o.next, o.top, f64::INFINITY, true);
            let below = self.cells[o.row][o.cell].1 + self.cell(o).bottom;
            bottom = bottom.max(end + below);
        }
        bottom
    }

    /// Puts as much of a row on the page as there is room for. Its cells have to be open
    /// already. `first` is for a row at the top of a page, which cannot go elsewhere.
    pub fn place(
        &self,
        row: usize,
        y: f64,
        room: f64,
        first: bool,
        open: &mut Vec<Open>,
    ) -> Placed {
        let content = &self.table.rows[row];
        let bottom = self.bottom(row, y, open);
        if bottom <= room + SLACK || (first && open.is_empty()) {
            open.retain(|o| self.reaches(o, row + 1));
            return Placed::Whole(bottom);
        }
        let too_low = self.untouched(row, open) && y + content.min_height > room + SLACK;
        if !first && (open.is_empty() || content.cant_split || too_low) {
            return Placed::Not;
        }
        let mut divided = open.clone();
        let edge = self.table.edge;
        let mut end = y;
        for o in &mut divided {
            let own = o.row == row && o.next == 0;
            let before = o.next;
            self.cut(o, room - edge, first);
            // Every cell has to start on the page, or none of them does.
            if own && !first && o.next == before {
                return Placed::Not;
            }
            end = end.max(o.end + self.cell(o).bottom + edge);
        }
        if divided.iter().all(|o| self.next(o).is_none()) {
            // Only empty room is left over.
            open.retain(|o| self.reaches(o, row + 1));
            return Placed::Whole(bottom.min(end.max(room)));
        }
        *open = divided;
        // Space below a paragraph does not need any room.
        Placed::Part(end.min(room.max(y)))
    }

    /// Ends the part of a cell on this page at `bottom`.
    pub fn cut(&self, open: &mut Open, bottom: f64, force: bool) {
        let pieces = self.pieces(open);
        let limit = bottom - self.cell(open).bottom;
        let (next, end) = take(pieces, open.next, open.top, limit, force);
        let after = pieces.get(next).filter(|_| next > open.next);
        open.next = next;
        open.end = end + after.map_or(0.0, |piece| piece.after);
    }
}

/// Returns the first piece from `from` on that does not fit above `limit`, and where those
/// before it end. With `force` there is always at least one that does.
fn take(pieces: &[Piece], from: usize, top: f64, limit: f64, force: bool) -> (usize, f64) {
    let mut y = top;
    let mut end = None;
    for (i, piece) in pieces.iter().enumerate().skip(from) {
        let first = i == from;
        if piece.may_start && !first {
            end = Some((i, y));
        }
        let below = y + piece.own + piece.height + if first { 0.0 } else { piece.after };
        if below > limit + SLACK {
            return match end {
                Some(end) => end,
                None if !force => (from, top),
                None if first => (i + 1, below),
                None => (i, y),
            };
        }
        y = below;
    }
    (pieces.len().max(from), y)
}

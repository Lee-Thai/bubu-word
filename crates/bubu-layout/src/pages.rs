use serde::{Deserialize, Serialize};

use crate::flow::{Block, Flow};
use crate::pieces::{pieces, Piece};
use crate::rows::{Open, Placed, Rows};

/// Differences this small only come from rounding.
pub const SLACK: f64 = 0.1;

/// The first thing on a page.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Start {
    pub block: usize,
    /// Which line of the paragraph or row of the table. Lines are counted across parts.
    pub line: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Page {
    pub start: Start,
    /// Index of the section that says how the page looks: the one of its first block.
    pub section: usize,
    /// The first page of that section.
    pub first: bool,
    /// From the top of the page to the end of the last line on it.
    pub used: f64,
    /// Height of the rows that repeat above the first one.
    pub header: f64,
    /// Space above the first line that counts here, as it starts a section.
    pub above: f64,
    /// The first row has another part on the page before.
    pub divided: bool,
    /// Cells with text that moves here from the page before, one by one. Without any, there
    /// can be room between the rows.
    pub cuts: Vec<Cut>,
}

/// Where the text of a cell moves from one page to the next.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cut {
    pub row: usize,
    /// Index among the cells that start in that row.
    pub cell: usize,
    /// The first line on the new page. The block is one of the cell.
    pub at: Start,
    /// Where the text above it ends, from the top of the page before.
    pub end: f64,
    /// Where it goes on, from the top of the new page.
    pub top: f64,
    /// Where the text of the cell starts, and on which page.
    pub origin_page: usize,
    pub origin: f64,
}

/// A place between two pages.
#[derive(Clone, Default)]
struct Break {
    piece: usize,
    /// Height of what is above it.
    y: f64,
    /// Cells with text on both sides, or only below when the row did not start yet.
    open: Vec<Open>,
    /// The row that starts the next page has its cells open already.
    inside: bool,
    /// That row also has text above the break.
    divided: bool,
}

struct Pages<'a> {
    flow: &'a Flow,
    pieces: Vec<Piece>,
    /// Same indexes as `blocks`.
    tables: Vec<Option<Rows<'a>>>,
}

/// Divides a document into pages. There is always at least one.
pub fn paginate(flow: &Flow) -> Vec<Page> {
    let rows = |block| match block {
        &Block::Paragraph(_) => None,
        Block::Table(table) => Some(Rows::new(table)),
    };
    let mut found = pieces(&flow.blocks).0;
    for section in flow
        .sections
        .iter()
        .filter(|s| !s.continuous && s.start > 0)
    {
        // Nothing is kept together with what is in another section.
        if let Some(first) = found.iter_mut().find(|p| p.at.block >= section.start) {
            first.must_start = true;
        }
    }
    let doc = Pages {
        flow,
        pieces: found,
        tables: flow.blocks.iter().map(rows).collect(),
    };
    let mut pages = Vec::new();
    let mut at = Break::default();
    loop {
        let (section, first, room) = doc.section(&at);
        let header = doc.header(&at, room);
        let start = doc.pieces.get(at.piece).map(|p| p.at);
        let cuts = doc.cuts(&at, header);
        let divided = at.divided;
        let above = doc.above(&at, first);
        let next = doc.fill(at, pages.len(), header, above, room);
        pages.push(Page {
            start: start.unwrap_or(Start { block: 0, line: 0 }),
            section,
            first,
            used: next.y,
            header,
            above,
            divided,
            cuts,
        });
        if next.piece >= doc.pieces.len() {
            return pages;
        }
        at = next;
    }
}

impl<'a> Pages<'a> {
    /// The section of a page that starts at a break, whether this is its first page, and
    /// the room for text.
    fn section(&self, at: &Break) -> (usize, bool, f64) {
        let piece = at.piece;
        let sections = &self.flow.sections;
        let block = self.pieces.get(piece).map_or(0, |p| p.at.block);
        let index = sections.iter().rposition(|s| s.start <= block);
        let Some(index) = index else {
            return (0, piece == 0 && !at.divided, f64::INFINITY);
        };
        let section = &sections[index];
        let before = piece.checked_sub(1).map(|p| self.pieces[p].at.block);
        let first = !at.divided && before.is_none_or(|block| block < section.start);
        let room = if first {
            section.first_height
        } else {
            section.height
        };
        (index, first, room)
    }

    /// The table and row of a piece.
    fn row(&self, piece: usize) -> Option<(&Rows<'a>, usize)> {
        let at = self.pieces.get(piece)?.at;
        Some((self.tables[at.block].as_ref()?, at.line))
    }

    /// Space above the first line of a page. Word leaves it out, even after a page break,
    /// but not where the document or a section starts.
    fn above(&self, at: &Break, first: bool) -> f64 {
        let Some(piece) = self.pieces.get(at.piece) else {
            return 0.0;
        };
        if at.piece == 0 {
            return piece.after + piece.own;
        }
        let starts = |s: &&crate::Section| !s.continuous && s.start <= piece.at.block;
        let section = self
            .flow
            .sections
            .iter()
            .rfind(|s| s.start <= piece.at.block);
        if first && section.as_ref().is_some_and(starts) && self.row(at.piece).is_none() {
            piece.own
        } else {
            0.0
        }
    }

    /// Height of the rows that repeat at the top of a page.
    fn header(&self, at: &Break, room: f64) -> f64 {
        let Some((rows, row)) = self.row(at.piece) else {
            return 0.0;
        };
        let height = rows.header(row);
        let first = &rows.table.rows[row];
        // Without the header, there is more room for a row that should stay in one piece.
        let crowded = !at.inside && first.cant_split && height + rows.height(row) > room + SLACK;
        if crowded || height > room / 2.0 {
            0.0
        } else {
            height
        }
    }

    fn cuts(&self, at: &Break, header: f64) -> Vec<Cut> {
        let Some((rows, _)) = self.row(at.piece) else {
            return vec![];
        };
        let cut = |o: &Open| {
            Some(Cut {
                row: o.row,
                cell: o.cell,
                at: rows.next(o)?.at,
                end: o.end,
                top: header + rows.cell(o).top,
                origin_page: o.origin.0,
                origin: o.origin.1,
            })
        };
        at.open.iter().filter_map(cut).collect()
    }

    /// Fills a page from a break on, and returns the one at its end.
    fn fill(&self, at: Break, page: usize, header: f64, above: f64, room: f64) -> Break {
        let first = at.piece;
        let mut y = header;
        let mut open = at.open;
        if let Some((rows, _)) = self.row(first) {
            for o in &mut open {
                o.top = header + rows.cell(o).top;
            }
        }
        // The last place where the page may end.
        let mut end: Option<Break> = None;
        for (i, piece) in self.pieces.iter().enumerate().skip(first) {
            let here = |y, open: &Vec<Open>| Break {
                piece: i,
                y,
                open: open.clone(),
                ..Break::default()
            };
            let mut before = piece.after + piece.own;
            if i == first {
                before = match self.row(i) {
                    Some(_) if first > 0 => piece.own,
                    _ => above,
                };
            } else {
                if piece.must_start {
                    return here(y, &open);
                }
                if piece.may_start {
                    end = Some(here(y, &open));
                }
            }
            let mut below = open.clone();
            let placed = match self.row(i) {
                Some((rows, row)) => {
                    if i > first || !at.inside {
                        rows.start(row, y + before, page, &mut below);
                    }
                    rows.place(row, y + before, room, i == first, &mut below)
                }
                None if i == first || y + before + piece.height <= room + SLACK => {
                    Placed::Whole(y + before + piece.height)
                }
                None => Placed::Not,
            };
            match placed {
                Placed::Whole(bottom) => (y, open) = (bottom, below),
                Placed::Part(bottom) => {
                    return Break {
                        piece: i,
                        y: bottom,
                        open: below,
                        inside: true,
                        divided: true,
                    }
                }
                // What is kept together but higher than a page is divided after all.
                Placed::Not => return self.between(end.unwrap_or_else(|| here(y, &open)), page),
            }
        }
        Break {
            piece: self.pieces.len(),
            y,
            ..Break::default()
        }
    }

    /// Divides the merged cells around a break between two rows.
    fn between(&self, mut at: Break, page: usize) -> Break {
        let Some((rows, row)) = self.row(at.piece) else {
            return at;
        };
        if at.open.is_empty() {
            return at;
        }
        for o in &mut at.open {
            rows.cut(o, at.y, false);
        }
        // On the screen nothing can stand between the rows of a merged cell, so what is
        // below moves cell by cell.
        rows.start(row, at.y, page, &mut at.open);
        at.inside = true;
        at
    }
}

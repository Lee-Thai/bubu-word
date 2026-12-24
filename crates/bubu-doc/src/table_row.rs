//! Formatting of table rows, which also holds that of their cells.

use crate::bytes::Bytes;
use crate::look::{rgb, Line, Shade};
use crate::sprm::{sprms, Sprm};

const CELL: usize = 20;
/// Word allows 63 columns.
const MAX_CELLS: usize = 63;

/// Top, left, bottom and right, and for tables the lines between rows and columns.
pub type Lines<const N: usize> = [Option<Line>; N];

#[derive(Clone, Default)]
pub struct Cell {
    /// Belongs to the cell on its left.
    pub merged: bool,
    /// Starts, or continues, a cell over several rows.
    pub starts_down: bool,
    pub continues_down: bool,
    pub align: u8,
    pub flow: u8,
    pub no_wrap: bool,
    pub lines: Lines<4>,
    pub shade: Option<Shade>,
    pub padding: [Option<u16>; 4],
}

#[derive(Clone, Default)]
pub struct Row {
    /// Left edge of every cell and the right one of the last.
    pub edges: Vec<i32>,
    pub cells: Vec<Cell>,
    pub align: u8,
    /// Half of the space between the text of two cells.
    pub gap: i32,
    pub header: bool,
    pub whole: bool,
    /// Negative when exact.
    pub height: i32,
    pub lines: Lines<6>,
    pub padding: [Option<u16>; 4],
    pub fixed: bool,
    pub right_to_left: bool,
    /// Attributes of the place of a table that stands beside the text.
    pub place: Vec<(&'static str, String)>,
}

impl Row {
    pub fn read(changes: &[u8]) -> Row {
        let mut row = Row {
            fixed: true,
            ..Row::default()
        };
        for sprm in sprms(changes) {
            // Damaged values only lose what they would have changed.
            let _ = row.apply(&sprm);
        }
        row
    }

    fn apply(&mut self, sprm: &Sprm) -> Option<()> {
        let value = sprm.value;
        match sprm.code {
            0x5400 | 0x548A => self.align = sprm.byte(),
            0x9602 => self.gap = sprm.int(),
            0x3403 | 0x3466 => self.whole = sprm.is_on(),
            0x3404 => self.header = sprm.is_on(),
            0x9407 => self.height = sprm.int(),
            0x3615 => self.fixed = !sprm.is_on(),
            0x560B => self.right_to_left = sprm.is_on(),
            0xD608 => self.define(value)?,
            0xD605 | 0xD613 => {
                for (index, line) in self.lines.iter_mut().enumerate() {
                    *line = match sprm.code {
                        0xD605 => Line::short(value.get(index * 4..)?),
                        _ => Line::long(value.get(index * 8..)?),
                    };
                }
            }
            0xD609 => {
                for (index, cell) in self.cells.iter_mut().enumerate() {
                    cell.shade = Shade::short(value.u16(index * 2)?);
                }
            }
            0xD612 | 0xD616 | 0xD60C => {
                let first = match sprm.code {
                    0xD612 => 0,
                    0xD616 => 22,
                    _ => 44,
                };
                for (index, cell) in self.cells.iter_mut().skip(first).enumerate() {
                    cell.shade = Shade::long(value.part(index * 10, 10)?);
                }
            }
            0xD62D => {
                let shade = Shade::long(value.get(2..)?);
                self.cells_of(value)
                    .for_each(|c| c.shade.clone_from(&shade));
            }
            0xD61A..=0xD61D => {
                let side = usize::from(sprm.code - 0xD61A);
                for (index, cell) in self.cells.iter_mut().enumerate() {
                    let color = rgb(value.get(index * 4..)?)?;
                    if let Some(line) = &mut cell.lines[side] {
                        line.color = color;
                    }
                }
            }
            0xD620 | 0xD62F => {
                let sides = value.u8(2)?;
                let line = match sprm.code {
                    0xD620 => Line::short(value.get(3..)?),
                    _ => Line::long(value.get(3..)?),
                };
                self.cells_of(value).for_each(|cell| {
                    for side in (0..4).filter(|side| sides >> side & 1 != 0) {
                        cell.lines[side].clone_from(&line);
                    }
                });
            }
            0xD62B => {
                let (index, kind) = (usize::from(value.u8(0)?), value.u8(1)?);
                let cell = self.cells.get_mut(index)?;
                cell.starts_down = kind == 3;
                cell.continues_down = kind == 1;
            }
            0xD62C => {
                let align = value.u8(2)?;
                self.cells_of(value).for_each(|cell| cell.align = align);
            }
            0xD632 | 0xD634 => {
                let (sides, unit, width) = (value.u8(2)?, value.u8(3)?, value.u16(4)?);
                // Three stands for twips.
                let width = (unit == 3).then_some(width);
                let set = |padding: &mut [Option<u16>; 4]| {
                    for side in (0..4).filter(|side| sides >> side & 1 != 0) {
                        padding[side] = width;
                    }
                };
                match sprm.code {
                    0xD632 => self.cells_of(value).for_each(|cell| set(&mut cell.padding)),
                    _ => set(&mut self.padding),
                }
            }
            0x360D | 0x940E..=0x9411 | 0x941E | 0x941F => self.set_place(sprm),
            _ => {}
        }
        Some(())
    }

    /// The cells from the first number in `value` up to the second.
    fn cells_of(&mut self, value: &[u8]) -> impl Iterator<Item = &mut Cell> {
        let first = value.u8(0).map_or(0, usize::from);
        let end = value.u8(1).map_or(0, usize::from);
        self.cells.iter_mut().take(end).skip(first)
    }

    fn define(&mut self, value: &[u8]) -> Option<()> {
        let count = usize::from(value.u8(0)?).min(MAX_CELLS);
        self.edges = (0..=count)
            .map(|i| value.i16(1 + i * 2).map(i32::from))
            .collect::<Option<_>>()?;
        // Only a damaged file goes back to the left.
        for index in 1..self.edges.len() {
            self.edges[index] = self.edges[index].max(self.edges[index - 1]);
        }
        let start = 1 + (count + 1) * 2;
        self.cells = (0..count)
            .map(|i| {
                let Some(cell) = value.part(start + i * CELL, CELL) else {
                    return Cell::default();
                };
                let flags = cell.u16(0).unwrap_or(0);
                Cell {
                    merged: flags & 2 != 0,
                    starts_down: flags >> 5 & 3 == 3,
                    continues_down: flags >> 5 & 3 == 1,
                    align: (flags >> 7 & 3) as u8,
                    flow: (flags >> 2 & 7) as u8,
                    no_wrap: flags & 0x2000 != 0,
                    lines: std::array::from_fn(|side| Line::short(&cell[4 + side * 4..])),
                    ..Cell::default()
                }
            })
            .collect();
        Some(())
    }

    fn set_place(&mut self, sprm: &Sprm) {
        let mut set = |name, value: String| {
            self.place.retain(|(n, _)| *n != name);
            self.place.push((name, value));
        };
        let value = sprm.int();
        match sprm.code {
            0x360D => {
                let vertical = ["margin", "page", "text"].get(usize::from(sprm.byte() >> 4 & 3));
                let across = ["text", "margin", "page"].get(usize::from(sprm.byte() >> 6));
                set("w:vertAnchor", vertical.unwrap_or(&"text").to_string());
                set("w:horzAnchor", across.unwrap_or(&"text").to_string());
            }
            0x940E => match value {
                -4 => set("w:tblpXSpec", "center".into()),
                -8 => set("w:tblpXSpec", "right".into()),
                -12 => set("w:tblpXSpec", "inside".into()),
                -16 => set("w:tblpXSpec", "outside".into()),
                _ => set("w:tblpX", value.to_string()),
            },
            0x940F => match value {
                -4 => set("w:tblpYSpec", "top".into()),
                -8 => set("w:tblpYSpec", "center".into()),
                -12 => set("w:tblpYSpec", "bottom".into()),
                _ => set("w:tblpY", value.to_string()),
            },
            0x9410 => set("w:leftFromText", value.to_string()),
            0x9411 => set("w:topFromText", value.to_string()),
            0x941E => set("w:rightFromText", value.to_string()),
            _ => set("w:bottomFromText", value.to_string()),
        }
    }
}

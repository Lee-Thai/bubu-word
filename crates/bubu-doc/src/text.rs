//! The text, which a .doc file may keep in pieces in any order.

use crate::bytes::{Bytes, Plc};
use crate::file::{File, Table};
use crate::DocError;

/// Bytes 0x80 to 0x9F of pieces with one byte for each character.
const WINDOWS_1252: [u16; 32] = [
    0x20AC, 0x81, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039,
    0x0152, 0x8D, 0x017D, 0x8F, 0x90, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
    0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x9D, 0x017E, 0x0178,
];

struct Piece {
    /// First character and the one after the last.
    start: u32,
    end: u32,
    /// Place of the first character in the main stream.
    offset: u32,
    /// Bytes for each character.
    width: u32,
    /// Formatting for the whole piece, from a quick save.
    extra: Vec<u8>,
}

pub struct Text {
    /// All characters, as UTF-16.
    pub units: Vec<u16>,
    pieces: Vec<Piece>,
}

impl Text {
    pub fn read(file: &File) -> Result<Text, DocError> {
        let (table, extras) = piece_table(file.table(Table::Pieces)).ok_or(DocError::Invalid)?;
        let mut text = Text {
            units: Vec::new(),
            pieces: Vec::new(),
        };
        for (start, end, record) in Plc::read(table, 8).iter() {
            let place = record.u32(2).ok_or(DocError::Invalid)?;
            let narrow = place & 0x4000_0000 != 0;
            let place = place & 0x3FFF_FFFF;
            let (offset, width) = if narrow { (place / 2, 1) } else { (place, 2) };
            let length = end.checked_sub(start).ok_or(DocError::Invalid)?;
            let bytes = (length as usize)
                .checked_mul(width as usize)
                .and_then(|n| file.main.part(offset as usize, n))
                .ok_or(DocError::Invalid)?;
            if start as usize != text.units.len() {
                return Err(DocError::Invalid);
            }
            // Pieces of a damaged file can overlap and ask for far more than is there.
            if text.units.len() + length as usize > file.main.len() * 4 {
                return Err(DocError::Invalid);
            }
            match narrow {
                true => text.units.extend(bytes.iter().map(|b| match b {
                    0x80..=0x9F => WINDOWS_1252[usize::from(*b) - 0x80],
                    b => u16::from(*b),
                })),
                false => text.units.extend(
                    bytes
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .map(|b| u16::from_le_bytes(*b)),
                ),
            }
            text.pieces.push(Piece {
                start,
                end,
                offset,
                width,
                extra: quick_format(record.u16(6).unwrap_or(0), &extras),
            });
        }
        Ok(text)
    }

    fn piece(&self, at: u32) -> Option<&Piece> {
        let index = self.pieces.partition_point(|p| p.end <= at);
        self.pieces.get(index).filter(|p| p.start <= at)
    }

    /// Where the formatting of a character is looked up: its place in the main stream.
    pub fn offset(&self, at: u32) -> Option<u32> {
        let piece = self.piece(at)?;
        Some(piece.offset + (at - piece.start) * piece.width)
    }

    /// How many characters from `at` on lie before `offset` and in the same piece.
    pub fn until(&self, at: u32, offset: u32) -> u32 {
        let Some(piece) = self.piece(at) else {
            return 1;
        };
        let here = piece.offset + (at - piece.start) * piece.width;
        let count = offset.saturating_sub(here).div_ceil(piece.width);
        count.clamp(1, piece.end - at)
    }

    pub fn extra(&self, at: u32) -> &[u8] {
        self.piece(at).map(|p| p.extra.as_slice()).unwrap_or(&[])
    }
}

/// The piece table and the formatting that pieces refer to.
fn piece_table(data: &[u8]) -> Option<(&[u8], Vec<&[u8]>)> {
    let mut extras = Vec::new();
    let mut at = 0;
    loop {
        match data.u8(at)? {
            1 => {
                let length = data.u16(at + 1)? as usize;
                extras.push(data.part(at + 3, length)?);
                at += 3 + length;
            }
            2 => {
                let length = data.u32(at + 1)? as usize;
                return Some((data.part(at + 5, length)?, extras));
            }
            _ => return None,
        }
    }
}

/// Paragraph and character settings that fit into the short form, by their number there.
const SHORT: &[(u16, u16)] = &[
    (0x05, 0x2403),
    (0x07, 0x2405),
    (0x08, 0x2406),
    (0x09, 0x2407),
    (0x0C, 0x260A),
    (0x18, 0x2416),
    (0x19, 0x2417),
    (0x33, 0x2431),
    (0x41, 0x0800),
    (0x42, 0x0801),
    (0x4D, 0x2A0C),
    (0x55, 0x0835),
    (0x56, 0x0836),
    (0x57, 0x0837),
    (0x5A, 0x083A),
    (0x5B, 0x083B),
    (0x5C, 0x083C),
    (0x5E, 0x2A3E),
    (0x62, 0x2A42),
    (0x68, 0x2A48),
];

fn quick_format(value: u16, extras: &[&[u8]]) -> Vec<u8> {
    if value & 1 != 0 {
        let index = usize::from(value >> 1);
        return extras.get(index).map(|e| e.to_vec()).unwrap_or_default();
    }
    let (short, operand) = (value >> 1 & 0x7F, (value >> 8) as u8);
    match SHORT.iter().find(|(n, _)| *n == short) {
        Some((_, code)) if short != 0 => {
            let code = code.to_le_bytes();
            vec![code[0], code[1], operand]
        }
        _ => vec![],
    }
}

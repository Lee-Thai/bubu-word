//! Formatting is stored as a list of small changes: a code, followed by a value.

use crate::bytes::Bytes;

const TABLE_CELLS: u16 = 0xD608;
const CHANGE_TABS: u16 = 0xC615;

/// One change. `value` leaves out the length that some values start with.
#[derive(Clone, Copy, Debug)]
pub struct Sprm<'a> {
    pub code: u16,
    pub value: &'a [u8],
}

impl Sprm<'_> {
    pub fn byte(&self) -> u8 {
        self.value.u8(0).unwrap_or(0)
    }

    pub fn is_on(&self) -> bool {
        self.byte() != 0
    }

    pub fn word(&self) -> u16 {
        self.value.u16(0).unwrap_or(0)
    }

    pub fn int(&self) -> i32 {
        i32::from(self.word() as i16)
    }

    pub fn long(&self) -> u32 {
        self.value.u32(0).unwrap_or(0)
    }
}

/// The changes in a list. Stops at the first damaged one.
pub fn sprms(mut data: &[u8]) -> impl Iterator<Item = Sprm<'_>> {
    std::iter::from_fn(move || {
        let code = data.u16(0)?;
        let (skip, length) = match code >> 13 {
            0 | 1 => (0, 1),
            2 | 4 | 5 => (0, 2),
            3 => (0, 4),
            7 => (0, 3),
            _ if code == TABLE_CELLS => (2, (data.u16(2)? as usize).checked_sub(1)?),
            _ => match data.u8(2)? {
                255 if code == CHANGE_TABS => (1, long_tabs(data)?),
                length => (1, usize::from(length)),
            },
        };
        let value = data.part(2 + skip, length)?;
        data = &data[2 + skip + length..];
        Some(Sprm { code, value })
    })
}

/// Length of a change of tab stops that is too long for one byte.
fn long_tabs(data: &[u8]) -> Option<usize> {
    let deleted = usize::from(data.u8(3)?);
    let added = usize::from(data.u8(4 + deleted * 4)?);
    Some(2 + deleted * 4 + added * 3)
}

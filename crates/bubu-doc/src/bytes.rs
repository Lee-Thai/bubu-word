//! Little-endian numbers in untrusted data. Reading past the end gives nothing.

pub trait Bytes {
    fn part(&self, at: usize, length: usize) -> Option<&[u8]>;

    fn u8(&self, at: usize) -> Option<u8> {
        self.part(at, 1).map(|b| b[0])
    }

    fn u16(&self, at: usize) -> Option<u16> {
        self.part(at, 2).map(|b| u16::from_le_bytes([b[0], b[1]]))
    }

    fn i16(&self, at: usize) -> Option<i16> {
        self.u16(at).map(|v| v as i16)
    }

    fn u32(&self, at: usize) -> Option<u32> {
        self.part(at, 4)
            .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }

    fn i32(&self, at: usize) -> Option<i32> {
        self.u32(at).map(|v| v as i32)
    }

    /// UTF-16 text of `length` units.
    fn utf16(&self, at: usize, length: usize) -> Option<String> {
        let bytes = self.part(at, length.checked_mul(2)?)?;
        let units: Vec<u16> = bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| u16::from_le_bytes(*b))
            .collect();
        Some(String::from_utf16_lossy(&units))
    }
}

impl Bytes for [u8] {
    fn part(&self, at: usize, length: usize) -> Option<&[u8]> {
        self.get(at..at.checked_add(length)?)
    }
}

/// A PLC: positions, followed by one record of `size` bytes for each but the last.
pub struct Plc<'a> {
    pub at: Vec<u32>,
    data: &'a [u8],
    size: usize,
}

impl<'a> Plc<'a> {
    pub fn read(data: &'a [u8], size: usize) -> Plc<'a> {
        let count = data.len().saturating_sub(4) / (4 + size);
        let at = match data.is_empty() {
            true => vec![],
            false => (0..=count).filter_map(|i| data.u32(i * 4)).collect(),
        };
        Plc { at, data, size }
    }

    pub fn len(&self) -> usize {
        self.at.len().saturating_sub(1)
    }

    pub fn record(&self, index: usize) -> &'a [u8] {
        let start = self.at.len() * 4 + index * self.size;
        self.data.part(start, self.size).unwrap_or_default()
    }

    /// Position, next position and record.
    pub fn iter(&self) -> impl Iterator<Item = (u32, u32, &'a [u8])> + '_ {
        (0..self.len()).map(|i| (self.at[i], self.at[i + 1], self.record(i)))
    }
}

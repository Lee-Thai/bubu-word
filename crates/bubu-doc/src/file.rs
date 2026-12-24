//! The streams of a .doc file and the table of contents they start with, the FIB.

use std::io::{Cursor, Read};

use crate::bytes::Bytes;
use crate::DocError;

const SIGNATURE: u16 = 0xA5EC;
/// First version of Word that writes this format.
const WORD_97: u16 = 0xC1;
const ENCRYPTED: u16 = 0x0100;
const TABLE_1: u16 = 0x0200;
/// Where the list of tables starts.
const TABLES: usize = 0x9A;

/// Tables of the file, by their place in that list.
#[derive(Clone, Copy)]
pub enum Table {
    Styles = 1,
    FootnoteRefs = 2,
    FootnoteTexts = 3,
    Sections = 6,
    Headers = 11,
    CharRuns = 12,
    Paragraphs = 13,
    Fonts = 15,
    BookmarkNames = 21,
    BookmarkStarts = 22,
    BookmarkEnds = 23,
    Settings = 31,
    Pieces = 33,
    ShapesMain = 40,
    ShapesHeader = 41,
    EndnoteRefs = 46,
    EndnoteTexts = 47,
    Drawings = 50,
    Authors = 51,
    TextBoxesMain = 56,
    TextBoxesHeader = 58,
    Lists = 73,
    ListUses = 74,
}

/// Lengths of the texts, which follow one another in this order.
#[derive(Clone, Copy, Default, Debug)]
pub struct Lengths {
    pub main: u32,
    pub footnotes: u32,
    pub headers: u32,
    pub comments: u32,
    pub endnotes: u32,
    pub boxes: u32,
    pub header_boxes: u32,
}

pub struct File {
    pub main: Vec<u8>,
    tables: Vec<u8>,
    pub data: Vec<u8>,
    pub lengths: Lengths,
}

impl File {
    pub fn open(bytes: &[u8]) -> Result<File, DocError> {
        let mut file =
            cfb::CompoundFile::open(Cursor::new(bytes)).map_err(|_| DocError::Invalid)?;
        let mut stream = |name: &str| {
            let mut content = Vec::new();
            let mut stream = file.open_stream(name).ok()?;
            // No stream can be longer than the file.
            let limit = bytes.len() as u64;
            stream.by_ref().take(limit).read_to_end(&mut content).ok()?;
            Some(content)
        };
        let Some(main) = stream("/WordDocument") else {
            // How newer files with a password are stored.
            return Err(match stream("/EncryptedPackage") {
                Some(_) => DocError::Encrypted,
                None => DocError::Invalid,
            });
        };
        let header = |at: usize| main.u16(at).ok_or(DocError::Invalid);
        let signature = header(0)?;
        let (version, flags) = (header(2)?, header(0x0A)?);
        if signature != SIGNATURE {
            // Older versions have signatures of their own.
            let old = matches!(signature, 0xA5DC | 0xA5DB | 0xA59B | 0xA59C);
            return Err(if old {
                DocError::TooOld
            } else {
                DocError::Invalid
            });
        }
        if version < WORD_97 {
            return Err(DocError::TooOld);
        }
        if flags & ENCRYPTED != 0 {
            return Err(DocError::Encrypted);
        }
        let name = match flags & TABLE_1 {
            0 => "/0Table",
            _ => "/1Table",
        };
        let length = |at: usize| main.u32(at).ok_or(DocError::Invalid);
        let lengths = Lengths {
            main: length(0x4C)?,
            footnotes: length(0x50)?,
            headers: length(0x54)?,
            comments: length(0x5C)?,
            endnotes: length(0x60)?,
            boxes: length(0x64)?,
            header_boxes: length(0x68)?,
        };
        Ok(File {
            tables: stream(name).ok_or(DocError::Invalid)?,
            data: stream("/Data").unwrap_or_default(),
            main,
            lengths,
        })
    }

    /// A table, or nothing if the file has none.
    pub fn table(&self, table: Table) -> &[u8] {
        self.range(table)
            .and_then(|(at, length)| self.tables.part(at, length))
            .unwrap_or_default()
    }

    /// A table and all that follows it. Some have more data behind their end.
    pub fn table_and_rest(&self, table: Table) -> (&[u8], &[u8]) {
        let rest = self
            .range(table)
            .and_then(|(at, length)| self.tables.get(at.checked_add(length)?..))
            .unwrap_or_default();
        (self.table(table), rest)
    }

    fn range(&self, table: Table) -> Option<(usize, usize)> {
        let at = TABLES + table as usize * 8;
        let count = self.main.u16(TABLES - 2)? as usize;
        if table as usize >= count {
            return None;
        }
        let (start, length) = (self.main.u32(at)?, self.main.u32(at + 4)?);
        (length > 0).then_some((start as usize, length as usize))
    }
}

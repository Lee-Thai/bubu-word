//! Builds small .doc files with made-up content, as Word 97 to 2003 lays them out.
#![allow(dead_code)]

use std::io::{Cursor, Read, Write};

use bubu_docx_model::{Block, Document, Inline, Paragraph};

pub const TEXT_AT: usize = 1024;
const PAGE: usize = 512;

pub fn sprm(code: u16, value: &[u8]) -> Vec<u8> {
    [&code.to_le_bytes()[..], value].concat()
}

/// A change whose value starts with its length.
pub fn long_sprm(code: u16, value: &[u8]) -> Vec<u8> {
    [&code.to_le_bytes()[..], &[value.len() as u8], value].concat()
}

pub fn word(value: i32) -> [u8; 2] {
    (value as i16).to_le_bytes()
}

/// A solid line as wide as half a point, and none.
pub const LINE: [u8; 4] = [4, 1, 0, 0];
pub const NO_LINE: [u8; 4] = [0, 0, 0, 0];

/// The definition of a table row: edges, and flags and lines of every cell.
pub fn row(edges: &[i32], cells: &[(u16, [u8; 4])]) -> Vec<u8> {
    let mut value = vec![cells.len() as u8];
    edges.iter().for_each(|e| value.extend(word(*e)));
    for (flags, line) in cells {
        value.extend(flags.to_le_bytes());
        value.extend([0, 0]);
        (0..4).for_each(|_| value.extend(line));
    }
    let length = (value.len() as u16 + 1).to_le_bytes();
    let mut all = sprm(0x2416, &[1]);
    all.extend(sprm(0x2417, &[1]));
    all.extend(sprm(0xD608, &length));
    all.extend(value);
    all
}

#[derive(Default)]
pub struct Doc {
    text: Vec<u16>,
    /// End and changes of every stretch.
    runs: Vec<(usize, Vec<u8>)>,
    paragraphs: Vec<(usize, u16, Vec<u8>)>,
    tables: Vec<(usize, Vec<u8>)>,
    main_length: Option<usize>,
    /// Other lengths, by their place in the header of the file.
    lengths: Vec<(usize, u32)>,
    pub data: Vec<u8>,
    pub narrow: bool,
    pub flags: u16,
    pub signature: Option<u16>,
    pub version: Option<u16>,
    pub section: Vec<u8>,
}

impl Doc {
    pub fn new() -> Doc {
        Doc::default()
    }

    pub fn run(&mut self, text: &str, changes: &[u8]) -> &mut Doc {
        self.text.extend(text.encode_utf16());
        self.runs.push((self.text.len(), changes.to_vec()));
        self
    }

    /// Ends a paragraph. `mark` is 13, or 7 in tables.
    pub fn end(&mut self, mark: char, style: u16, changes: &[u8]) -> &mut Doc {
        self.run(&mark.to_string(), &[]);
        self.paragraphs
            .push((self.text.len(), style, changes.to_vec()));
        self
    }

    pub fn paragraph(&mut self, text: &str) -> &mut Doc {
        self.run(text, &[]).end('\r', 0, &[])
    }

    pub fn cell(&mut self, text: &str) -> &mut Doc {
        self.run(text, &[]).end('\u{7}', 0, &sprm(0x2416, &[1]))
    }

    pub fn length(&self) -> u32 {
        self.text.len() as u32
    }

    /// The main text ends here. What follows belongs to `lengths`.
    pub fn end_main(&mut self) -> &mut Doc {
        self.main_length = Some(self.text.len());
        self
    }

    pub fn other_text(&mut self, at: usize, length: u32) -> &mut Doc {
        self.lengths.push((at, length));
        self
    }

    pub fn table(&mut self, number: usize, content: Vec<u8>) -> &mut Doc {
        self.tables.push((number, content));
        self
    }

    pub fn build(&self) -> Vec<u8> {
        let (main, table) = self.streams();
        pack(&main, &table, &self.data)
    }

    pub fn streams(&self) -> (Vec<u8>, Vec<u8>) {
        let mut main = vec![0; TEXT_AT];
        let set = |main: &mut Vec<u8>, at: usize, value: u16| {
            main[at..at + 2].copy_from_slice(&value.to_le_bytes())
        };
        set(&mut main, 0, self.signature.unwrap_or(0xA5EC));
        set(&mut main, 2, self.version.unwrap_or(0xC1));
        set(&mut main, 0x0A, 0x0200 | self.flags);
        set(&mut main, 0x20, 14);
        set(&mut main, 0x3E, 22);
        set(&mut main, 0x98, 93);
        let length = self.main_length.unwrap_or(self.text.len()) as u32;
        main[0x4C..0x50].copy_from_slice(&length.to_le_bytes());
        for (at, length) in &self.lengths {
            main[*at..*at + 4].copy_from_slice(&length.to_le_bytes());
        }
        let width = if self.narrow { 1 } else { 2 };
        for unit in &self.text {
            main.extend(&unit.to_le_bytes()[..width]);
        }
        let place = |at: usize| (TEXT_AT + at * width) as u32;

        let mut characters = Vec::new();
        let mut start = 0;
        for (end, changes) in &self.runs {
            let mut entry = vec![0; PAGE - 9];
            let at = PAGE - 2 - changes.len().next_multiple_of(2) - 2;
            entry[0] = (at / 2) as u8;
            let at = at - 8;
            entry[at] = changes.len() as u8;
            entry[at + 1..at + 1 + changes.len()].copy_from_slice(changes);
            characters.push((place(start), place(*end), entry));
            start = *end;
        }
        let mut paragraphs = Vec::new();
        start = 0;
        for (end, style, changes) in &self.paragraphs {
            let mut content = style.to_le_bytes().to_vec();
            content.extend(changes);
            content.resize(content.len().next_multiple_of(2), 0);
            let mut entry = vec![0; PAGE - 9];
            let at = PAGE - 4 - content.len();
            entry[0] = (at / 2) as u8;
            entry[at - 8 + 1] = (content.len() / 2) as u8;
            entry[at - 8 + 2..at - 8 + 2 + content.len()].copy_from_slice(&content);
            paragraphs.push((place(start), place(*end), entry));
            start = *end;
        }

        let mut table = Vec::new();
        let mut tables = self.tables.clone();
        tables.push((12, pages(&mut main, &characters)));
        tables.push((13, pages(&mut main, &paragraphs)));
        let mut section = vec![0; 12];
        section[2..6].copy_from_slice(&(main.len() as u32).to_le_bytes());
        main.extend((self.section.len() as u16).to_le_bytes());
        main.extend(&self.section);
        if !tables.iter().any(|(n, _)| *n == 6) {
            tables.push((6, plc(&[0, length], &[section])));
        }
        let mut piece = vec![0; 8];
        let at = match self.narrow {
            true => (TEXT_AT * 2) as u32 | 0x4000_0000,
            false => TEXT_AT as u32,
        };
        piece[2..6].copy_from_slice(&at.to_le_bytes());
        let pieces = plc(&[0, self.text.len() as u32], &[piece]);
        let mut all = vec![2];
        all.extend((pieces.len() as u32).to_le_bytes());
        all.extend(pieces);
        tables.push((33, all));
        for (number, default) in [(1, styles()), (15, fonts())] {
            if !tables.iter().any(|(n, _)| *n == number) {
                tables.push((number, default));
            }
        }
        for (number, content) in tables {
            let at = 0x9A + number * 8;
            // The levels of the lists follow their table and do not count.
            let length = match number {
                73 => 2 + content[0] as usize * 28,
                _ => content.len(),
            };
            main[at..at + 4].copy_from_slice(&(table.len() as u32).to_le_bytes());
            main[at + 4..at + 8].copy_from_slice(&(length as u32).to_le_bytes());
            table.extend(content);
        }
        (main, table)
    }
}

/// Puts every entry on a page of its own.
fn pages(main: &mut Vec<u8>, entries: &[(u32, u32, Vec<u8>)]) -> Vec<u8> {
    let mut positions = Vec::new();
    let mut numbers = Vec::new();
    for (start, end, content) in entries {
        main.resize(main.len().next_multiple_of(PAGE), 0);
        positions.push(*start);
        numbers.push(((main.len() / PAGE) as u32).to_le_bytes().to_vec());
        main.extend(start.to_le_bytes());
        main.extend(end.to_le_bytes());
        main.extend(content);
        main.push(1);
    }
    positions.push(entries.last().map_or(0, |e| e.1));
    plc(&positions, &numbers)
}

pub fn plc(positions: &[u32], records: &[Vec<u8>]) -> Vec<u8> {
    let mut all: Vec<u8> = positions.iter().flat_map(|p| p.to_le_bytes()).collect();
    records.iter().for_each(|r| all.extend(r));
    all
}

pub fn pack(main: &[u8], table: &[u8], data: &[u8]) -> Vec<u8> {
    let mut file = cfb::CompoundFile::create(Cursor::new(Vec::new())).unwrap();
    for (name, content) in [("/WordDocument", main), ("/1Table", table), ("/Data", data)] {
        file.create_stream(name)
            .unwrap()
            .write_all(content)
            .unwrap();
    }
    file.flush().unwrap();
    file.into_inner().into_inner()
}

fn fonts() -> Vec<u8> {
    let mut all = vec![2, 0, 0, 0];
    for name in ["Times New Roman", "Arial"] {
        let mut entry = vec![0; 39];
        entry.extend(name.encode_utf16().chain([0]).flat_map(u16::to_le_bytes));
        all.push(entry.len() as u8);
        all.extend(entry);
    }
    all
}

/// "Normal", and "heading 1" which is bold and centered.
fn styles() -> Vec<u8> {
    let style = |number: u16, base: u16, name: &str, paragraph: &[u8], character: &[u8]| {
        let mut entry = Vec::new();
        entry.extend(number.to_le_bytes());
        entry.extend((1 | base << 4).to_le_bytes());
        entry.extend(2u16.to_le_bytes());
        entry.extend([0; 4]);
        entry.extend((name.encode_utf16().count() as u16).to_le_bytes());
        entry.extend(name.encode_utf16().chain([0]).flat_map(u16::to_le_bytes));
        for part in [
            [&number.to_le_bytes(), paragraph].concat(),
            character.to_vec(),
        ] {
            entry.resize(entry.len().next_multiple_of(2), 0);
            entry.extend((part.len() as u16).to_le_bytes());
            entry.extend(part);
        }
        entry.resize(entry.len().next_multiple_of(2), 0);
        [&(entry.len() as u16).to_le_bytes()[..], &entry].concat()
    };
    let mut all = 18u16.to_le_bytes().to_vec();
    all.extend(2u16.to_le_bytes());
    all.extend(10u16.to_le_bytes());
    all.extend([0; 14]);
    all.extend(style(0, 0xFFF, "Normal", &[], &sprm(0x4A43, &word(26))));
    all.extend(style(
        1,
        0,
        "Tiêu đề 1",
        &sprm(0x2403, &[1]),
        &sprm(0x0835, &[1]),
    ));
    all
}

/// Converts the file and reads the result as the app does.
pub fn read(doc: &[u8]) -> Document {
    let docx = bubu_doc::to_docx(doc).expect("converts").docx;
    bubu_docx::read_docx_bytes(&docx).expect("is a valid .docx")
}

/// One part of the new file.
pub fn part(doc: &[u8], name: &str) -> String {
    let docx = bubu_doc::to_docx(doc).expect("converts").docx;
    let mut zip = zip::ZipArchive::new(Cursor::new(docx)).unwrap();
    let mut content = String::new();
    zip.by_name(name)
        .expect("has the part")
        .read_to_string(&mut content)
        .unwrap();
    content
}

pub fn paragraphs(document: &Document) -> Vec<&Paragraph> {
    let own = document.blocks.iter();
    own.filter_map(|b| match b {
        Block::Paragraph(p) => Some(p),
        _ => None,
    })
    .collect()
}

pub fn text(paragraph: &Paragraph) -> String {
    let runs = paragraph.content.iter();
    runs.map(|i| match i {
        Inline::Text(run) => run.text.as_str(),
        _ => "",
    })
    .collect()
}

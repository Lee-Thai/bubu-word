//! Lists of names the formatting refers to by number.

use crate::bytes::Bytes;
use crate::character::Names;
use crate::file::{File, Table};

#[derive(Default)]
pub struct FileNames {
    fonts: Vec<String>,
    authors: Vec<String>,
    pub styles: Vec<Option<String>>,
}

impl FileNames {
    pub fn read(file: &File) -> FileNames {
        FileNames {
            fonts: fonts(file.table(Table::Fonts)),
            authors: strings(file.table(Table::Authors)),
            styles: vec![],
        }
    }
}

impl Names for FileNames {
    fn font(&self, index: u16) -> Option<&str> {
        let name = self.fonts.get(usize::from(index))?;
        (!name.is_empty()).then_some(name)
    }

    fn style_id(&self, index: u16) -> Option<&str> {
        self.styles.get(usize::from(index))?.as_deref()
    }

    fn author(&self, index: u16) -> String {
        let name = self.authors.get(usize::from(index));
        name.cloned().unwrap_or_else(|| "Unknown".into())
    }
}

/// Every entry has its length, facts about the font and then the name up to a zero.
fn fonts(data: &[u8]) -> Vec<String> {
    const NAME: usize = 40;
    let mut fonts = Vec::new();
    let mut at = 4;
    while let Some(length) = data.u8(at).map(usize::from) {
        let entry = data.part(at + 1, length).unwrap_or_default();
        let name = entry
            .get(NAME - 1..)
            .and_then(|rest| rest.utf16(0, rest.len() / 2))
            .unwrap_or_default();
        fonts.push(name.split('\0').next().unwrap_or_default().to_string());
        at += 1 + length;
    }
    fonts
}

/// A list of UTF-16 strings, each with its length and a fixed number of other bytes.
pub fn strings(data: &[u8]) -> Vec<String> {
    let mut names = Vec::new();
    if data.u16(0) != Some(0xFFFF) {
        return names;
    }
    let (count, other) = (data.u16(2).unwrap_or(0), data.u16(4).unwrap_or(0));
    let mut at = 6;
    for _ in 0..count {
        let Some(length) = data.u16(at).map(usize::from) else {
            break;
        };
        let Some(name) = data.utf16(at + 2, length) else {
            break;
        };
        names.push(name);
        at += 2 + length * 2 + usize::from(other);
    }
    names
}

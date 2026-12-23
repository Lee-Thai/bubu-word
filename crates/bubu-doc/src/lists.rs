//! Lists and how their numbers look.

use crate::bytes::Bytes;
use crate::character::{Character, Names};
use crate::file::{File, Table};
use crate::package::W_NS;
use crate::paragraph::Paragraph;
use crate::props::escape;

const LIST: usize = 28;
const USE: usize = 16;
const LEVEL: usize = 28;

struct Level {
    start: i32,
    format: u8,
    align: u8,
    legal: bool,
    /// What follows the number: a tab, a space or nothing.
    follow: u8,
    no_restart: bool,
    restart_after: u8,
    text: String,
    paragraph: Vec<u8>,
    character: Vec<u8>,
}

struct List {
    id: i32,
    levels: Vec<Level>,
}

struct Change {
    level: u32,
    start: Option<i32>,
    replacement: Option<Level>,
}

struct Use {
    list: i32,
    changes: Vec<Change>,
}

pub struct Lists {
    lists: Vec<List>,
    /// Paragraphs refer to these, counting from one.
    uses: Vec<Use>,
}

impl Lists {
    pub fn read(file: &File) -> Lists {
        let (table, mut levels) = file.table_and_rest(Table::Lists);
        let count = usize::from(table.u16(0).unwrap_or(0));
        let mut lists = Vec::new();
        let entries = table.get(2..).unwrap_or_default().as_chunks::<LIST>().0;
        for entry in entries {
            if lists.len() == count {
                break;
            }
            let simple = entry[26] & 1 != 0;
            let number = if simple { 1 } else { 9 };
            let levels = (0..number).map_while(|_| read_level(&mut levels)).collect();
            lists.push(List {
                id: entry.i32(0).unwrap_or(0),
                levels,
            });
        }
        Lists {
            lists,
            uses: read_uses(file.table(Table::ListUses)).unwrap_or_default(),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.uses.is_empty()
    }

    pub fn has(&self, number: &str) -> bool {
        let Ok(number) = number.parse::<usize>() else {
            return false;
        };
        let Some(found) = number.checked_sub(1).and_then(|i| self.uses.get(i)) else {
            return false;
        };
        self.lists.iter().any(|l| l.id == found.list)
    }

    pub fn to_xml(&self, names: &dyn Names) -> String {
        let mut xml = format!(r#"<w:numbering xmlns:w="{W_NS}">"#);
        for (index, list) in self.lists.iter().enumerate() {
            let kind = match list.levels.len() {
                1 => "singleLevel",
                _ => "multilevel",
            };
            let levels: String = (0..)
                .zip(&list.levels)
                .map(|(n, level)| level.to_xml(n, names))
                .collect();
            xml.push_str(&format!(
                r#"<w:abstractNum w:abstractNumId="{index}"><w:multiLevelType w:val="{kind}"/>{levels}</w:abstractNum>"#
            ));
        }
        for (number, item) in (1..).zip(&self.uses) {
            let Some(list) = self.lists.iter().position(|l| l.id == item.list) else {
                continue;
            };
            let changes: String = item.changes.iter().map(|c| c.to_xml(names)).collect();
            xml.push_str(&format!(
                r#"<w:num w:numId="{number}"><w:abstractNumId w:val="{list}"/>{changes}</w:num>"#
            ));
        }
        xml.push_str("</w:numbering>");
        xml
    }
}

impl Change {
    fn to_xml(&self, names: &dyn Names) -> String {
        let start = match self.start {
            Some(start) => format!(r#"<w:startOverride w:val="{start}"/>"#),
            None => String::new(),
        };
        let level = match &self.replacement {
            Some(level) => level.to_xml(self.level, names),
            None => String::new(),
        };
        format!(
            r#"<w:lvlOverride w:ilvl="{}">{start}{level}</w:lvlOverride>"#,
            self.level
        )
    }
}

impl Level {
    fn to_xml(&self, number: u32, names: &dyn Names) -> String {
        let format = match self.format {
            1 => "upperRoman",
            2 => "lowerRoman",
            3 => "upperLetter",
            4 => "lowerLetter",
            5 => "ordinal",
            22 => "decimalZero",
            23 => "bullet",
            255 => "none",
            _ => "decimal",
        };
        let restart = match self.no_restart {
            true => format!(r#"<w:lvlRestart w:val="{}"/>"#, self.restart_after),
            false => String::new(),
        };
        let legal = if self.legal { "<w:isLgl/>" } else { "" };
        let follow = match self.follow {
            1 => r#"<w:suff w:val="space"/>"#,
            2 => r#"<w:suff w:val="nothing"/>"#,
            _ => "",
        };
        let align = match self.align {
            1 => "center",
            2 => "right",
            _ => "left",
        };
        // Digits below nine stand for the numbers of the levels.
        let mut text = String::new();
        for c in self.text.chars() {
            match u32::from(c) {
                n @ 0..=8 => text.push_str(&format!("%{}", n + 1)),
                _ => text.push_str(&escape(c.encode_utf8(&mut [0; 4]))),
            }
        }
        let mut paragraph = Paragraph::new();
        paragraph.apply(&self.paragraph);
        let mut character = Character::new();
        character.apply(&self.character, names, &|_| false);
        format!(
            r#"<w:lvl w:ilvl="{number}"><w:start w:val="{start}"/><w:numFmt w:val="{format}"/>{restart}{legal}{follow}<w:lvlText w:val="{text}"/><w:lvlJc w:val="{align}"/><w:pPr>{paragraph}</w:pPr><w:rPr>{character}</w:rPr></w:lvl>"#,
            start = self.start.max(0),
            paragraph = paragraph.props.to_xml(),
            character = character.props.to_xml()
        )
    }
}

/// Reads a level and moves `data` behind it.
fn read_level(data: &mut &[u8]) -> Option<Level> {
    let flags = data.u8(5)?;
    let character = usize::from(data.u8(24)?);
    let paragraph = usize::from(data.u8(25)?);
    let text_at = LEVEL + paragraph + character;
    let length = usize::from(data.u16(text_at)?);
    let level = Level {
        start: data.i32(0)?,
        format: data.u8(4)?,
        align: flags & 3,
        legal: flags & 4 != 0,
        no_restart: flags & 8 != 0,
        follow: data.u8(15)?,
        restart_after: data.u8(26)?,
        paragraph: data.part(LEVEL, paragraph)?.to_vec(),
        character: data.part(LEVEL + paragraph, character)?.to_vec(),
        text: data.utf16(text_at + 2, length)?,
    };
    *data = data.get(text_at + 2 + length * 2..)?;
    Some(level)
}

fn read_uses(table: &[u8]) -> Option<Vec<Use>> {
    let count = table.u32(0)? as usize;
    let mut rest = table.get(4usize.checked_add(count.checked_mul(USE)?)?..)?;
    let mut uses = Vec::new();
    for index in 0..count {
        let entry = table.part(4 + index * USE, USE)?;
        let mut changes = Vec::new();
        rest = rest.get(4..).unwrap_or_default();
        for _ in 0..entry[12] {
            let (Some(start), Some(flags)) = (rest.i32(0), rest.u32(4)) else {
                break;
            };
            rest = &rest[8..];
            let replacement = match flags & 0x20 {
                0 => None,
                _ => read_level(&mut rest),
            };
            changes.push(Change {
                level: (flags & 0xF).min(8),
                start: (flags & 0x10 != 0 && replacement.is_none()).then_some(start),
                replacement,
            });
        }
        uses.push(Use {
            list: entry.i32(0)?,
            changes,
        });
    }
    Some(uses)
}

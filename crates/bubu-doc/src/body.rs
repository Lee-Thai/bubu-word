//! The text itself: paragraphs, tables and what stands between the letters.

use crate::bytes::Bytes;
use crate::character::Character;
use crate::document::{Bookmark, Output, Source, Story};
use crate::fields::{self, Context, Item};
use crate::package::Part;
use crate::paragraph::Paragraph;
use crate::props::escape;
use crate::run_xml::{run_props, text_xml, wrap};
use crate::table::{self, Filled};
use crate::table_row::Row;

const PARAGRAPH_END: u16 = 0x0D;
const CELL_END: u16 = 0x07;
const PAGE_BREAK: u16 = 0x0C;

/// A paragraph with its place in the text.
struct Entry {
    start: u32,
    /// The mark that ends it.
    end: u32,
    style: u16,
    paragraph: Paragraph,
    changes: Vec<u8>,
    closes_cell: bool,
}

/// What is needed on the way through one text.
pub struct Walk<'a> {
    pub source: &'a Source,
    pub story: Story,
    /// Headers and footers of every section.
    pub references: &'a [String],
    pub part: &'a mut Part,
    pub out: &'a mut Output,
    /// Open fields, and whether their result has begun.
    pub open: Vec<bool>,
}

struct Links<'a> {
    source: &'a Source,
    part: &'a mut Part,
}

impl Context for Links<'_> {
    fn address(&mut self, url: &str) -> String {
        self.part.link("hyperlink", url, true)
    }

    fn is_ticked(&self, settings: u32) -> bool {
        let data = &self.source.file.data;
        let head = data.u16(settings as usize + 4).map_or(0, usize::from);
        let at = settings as usize + head;
        let state = data.u16(at + 4).unwrap_or(0) >> 2 & 0x1F;
        match state {
            // Never touched. The default is behind the name.
            25 => {
                let name = data.u16(at + 10).map_or(0, usize::from);
                data.u16(at + 12 + name * 2 + 2) == Some(1)
            }
            state => state == 1,
        }
    }
}

impl Source {
    /// Markup of the paragraphs and tables between two characters.
    pub fn blocks(
        &self,
        story: Story,
        range: (u32, u32),
        references: &[String],
        part: &mut Part,
        out: &mut Output,
    ) -> String {
        let entries = self.entries(story, range);
        let mut walk = Walk {
            source: self,
            story,
            references,
            part,
            out,
            open: vec![],
        };
        let mut xml = walk.blocks(&entries, 0);
        if !xml.ends_with("</w:p>") {
            xml.push_str("<w:p/>");
        }
        xml
    }

    fn entries(&self, story: Story, (from, to): (u32, u32)) -> Vec<Entry> {
        let units = &self.text.units[from as usize..to as usize];
        let ends_section = |at: u32| {
            story == Story::Main
                && self
                    .sections
                    .binary_search_by_key(&(at + 1), |s| s.end)
                    .is_ok()
        };
        let mut entries = Vec::new();
        let mut start = from;
        for (at, unit) in (from..).zip(units) {
            let ends = match *unit {
                PARAGRAPH_END | CELL_END => true,
                PAGE_BREAK => ends_section(at),
                _ => false,
            };
            if ends {
                entries.push(self.entry(start, at));
                start = at + 1;
            }
        }
        if start < to {
            entries.push(self.entry(start, to));
        }
        entries
    }

    fn entry(&self, start: u32, end: u32) -> Entry {
        // Without a mark, the last character has the formatting.
        let mark = end.min(self.text.units.len() as u32 - 1);
        let offset = self.text.offset(mark).unwrap_or(0);
        let found = self.paragraphs.find(offset);
        let mut changes = found.changes.to_vec();
        changes.extend(self.text.extra(mark));
        let mut paragraph = Paragraph::new();
        paragraph.apply(&changes);
        let is_cell_mark = self.text.units[mark as usize] == CELL_END;
        Entry {
            start,
            end,
            style: found.style,
            closes_cell: !paragraph.ends_row && (is_cell_mark || paragraph.ends_inner_cell),
            paragraph,
            changes,
        }
    }

    fn character(&self, style: u16, at: u32) -> (Character, u32) {
        let mut character = Character::new();
        let Some(offset) = self.text.offset(at) else {
            return (character, 1);
        };
        let found = self.characters.find(offset);
        let is_on = |name: &str| self.styles.is_on(style, name, &self.names);
        character.apply(found.changes, &self.names, &is_on);
        character.apply(self.text.extra(at), &self.names, &is_on);
        (character, self.text.until(at, found.end))
    }
}

impl Walk<'_> {
    fn blocks(&mut self, entries: &[Entry], depth: u32) -> String {
        let mut xml = String::new();
        let mut index = 0;
        while let Some(entry) = entries.get(index) {
            if entry.paragraph.depth() <= depth {
                xml.push_str(&self.paragraph(entry));
                index += 1;
                continue;
            }
            let inside = |e: &&Entry| e.paragraph.depth() > depth;
            let length = entries[index..].iter().take_while(inside).count();
            xml.push_str(&self.table(&entries[index..index + length], depth + 1));
            index += length;
        }
        xml
    }

    fn table(&mut self, entries: &[Entry], depth: u32) -> String {
        let mut rows: Vec<Filled> = Vec::new();
        let mut cells: Vec<String> = Vec::new();
        let mut start = 0;
        for (index, entry) in entries.iter().enumerate() {
            if entry.paragraph.depth() != depth {
                continue;
            }
            if entry.paragraph.ends_row {
                let row = Row::read(&entry.changes);
                if row.cells.is_empty() || cells.is_empty() {
                    // Without a shape, only the text can be saved.
                    start = index + 1;
                    continue;
                }
                rows.push(Filled {
                    row,
                    cells: std::mem::take(&mut cells),
                });
                start = index + 1;
            } else if entry.closes_cell {
                cells.push(self.blocks(&entries[start..=index], depth));
                start = index + 1;
            }
        }
        let mut xml = match rows.is_empty() {
            true => String::new(),
            false => table::to_xml(&rows),
        };
        // Text of a damaged table that no row takes up.
        cells.iter().for_each(|cell| xml.push_str(cell));
        for entry in &entries[start..] {
            xml.push_str(&self.paragraph(entry));
        }
        xml
    }

    fn paragraph(&mut self, entry: &Entry) -> String {
        let source = self.source;
        let mut props = entry.paragraph.props.clone();
        if let Some(id) = source.names.styles.get(usize::from(entry.style)) {
            if let Some(id) = id.as_deref().filter(|id| *id != "Normal") {
                props.val("w:pStyle", id);
            }
        }
        let list = props.get("w:numPr/w:numId", "w:val").map(str::to_string);
        if list.is_some_and(|id| id != "0" && !source.lists.has(&id)) {
            props.remove("w:numPr/w:numId");
            props.remove("w:numPr/w:ilvl");
        }
        let mut xml = format!("<w:p><w:pPr>{}", props.to_xml());
        let (mark, _) = source.character(entry.style, entry.end);
        let mark = run_props(&mark, true);
        xml.push_str(&mark);
        let last = source.sections.len() - 1;
        if self.story == Story::Main {
            let ended = |s: &crate::section::Section| s.end == entry.end + 1;
            if let Some(index) = source.sections[..last].iter().position(ended) {
                let references = self.references.get(index).map_or("", String::as_str);
                xml.push_str(&source.sections[index].to_xml(references));
            }
        }
        xml.push_str("</w:pPr>");
        let items = self.items(entry);
        let mut links = Links {
            source,
            part: self.part,
        };
        xml.push_str(&fields::to_xml(&items, &mut links));
        xml.push_str("</w:p>");
        xml
    }

    fn items(&mut self, entry: &Entry) -> Vec<Item> {
        let mut items = Vec::new();
        let mut at = entry.start;
        while at < entry.end {
            let (character, length) = self.source.character(entry.style, at);
            let end = (at + length).min(entry.end);
            self.run(&character, at, end, &mut items);
            at = end;
        }
        self.bookmarks(entry.end, &mut items);
        items
    }

    fn bookmarks(&mut self, at: u32, items: &mut Vec<Item>) {
        if self.story != Story::Main {
            return;
        }
        for bookmark in self.source.bookmarks.get(&at).into_iter().flatten() {
            items.push(Item::Xml(match bookmark {
                Bookmark::Start(id, name) => format!(
                    r#"<w:bookmarkStart w:id="{id}" w:name="{}"/>"#,
                    escape(name)
                ),
                Bookmark::End(id) => format!(r#"<w:bookmarkEnd w:id="{id}"/>"#),
            }));
        }
    }

    /// Characters with the same formatting.
    fn run(&mut self, character: &Character, from: u32, to: u32, items: &mut Vec<Item>) {
        let props = run_props(character, false);
        let mut text: Vec<u16> = Vec::new();
        for at in from..to {
            let unit = self.source.text.units[at as usize];
            if self.source.bookmarks.contains_key(&at) {
                self.flush(&mut text, character, &props, items);
                self.bookmarks(at, items);
            }
            let item = match unit {
                0x13 => {
                    self.open.push(false);
                    Some(Item::Begin(props.clone()))
                }
                0x14 => {
                    if let Some(open) = self.open.last_mut() {
                        *open = true;
                    }
                    Some(Item::Separate(props.clone()))
                }
                0x15 => self.open.pop().map(|_| Item::End(props.clone())),
                _ => None,
            };
            if item.is_some() || matches!(unit, 0x13..=0x15) {
                self.flush(&mut text, character, &props, items);
                items.extend(item);
                continue;
            }
            let stands_for_something = character.special && matches!(unit, 0..=8 | 0x28)
                || unit < 0x20 && !matches!(unit, 9 | 0x0B | 0x0C | 0x0E | 0x1E | 0x1F);
            if !stands_for_something {
                text.push(unit);
                continue;
            }
            self.flush(&mut text, character, &props, items);
            if let (1, true, Some(place)) = (unit, character.is_data, character.place) {
                items.push(Item::Settings(place));
            } else if let Some(xml) = self.special(unit, character, at) {
                items.push(Item::Xml(wrap(
                    &format!("<w:r>{props}{xml}</w:r>"),
                    character,
                )));
            }
        }
        self.flush(&mut text, character, &props, items);
    }

    fn flush(
        &mut self,
        text: &mut Vec<u16>,
        character: &Character,
        props: &str,
        items: &mut Vec<Item>,
    ) {
        if text.is_empty() {
            return;
        }
        let units = std::mem::take(text);
        let content = String::from_utf16_lossy(&units);
        if self.open.last() == Some(&false) {
            items.push(Item::Code {
                props: props.into(),
                text: content,
            });
            return;
        }
        let run = format!(
            "<w:r>{props}{}</w:r>",
            text_xml(&content, character.is_deleted)
        );
        items.push(Item::Xml(wrap(&run, character)));
    }
}

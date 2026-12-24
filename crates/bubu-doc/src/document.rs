//! Puts the document together: the text, its headers and notes, and what they refer to.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use crate::art::{Art, Picture};
use crate::bytes::{Bytes, Plc};
use crate::drawing::Place;
use crate::file::{File, Table};
use crate::lists::Lists;
use crate::names::{strings, FileNames};
use crate::package::{namespaces, write, Part, W_NS};
use crate::runs::Runs;
use crate::section::{self, Section};
use crate::styles::Styles;
use crate::text::Text;
use crate::{Converted, DocError, Lost};

/// Notes of a .docx file start behind the two that hold their separators.
const FIRST_NOTE: usize = 2;

/// One of the texts of the file.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Story {
    Main,
    Note,
    Header,
    Box { in_header: bool },
}

impl Story {
    pub fn in_header(self) -> bool {
        matches!(self, Story::Header | Story::Box { in_header: true })
    }
}

pub enum Bookmark {
    Start(usize, String),
    End(usize),
}

/// The file, taken apart.
pub struct Source {
    pub file: File,
    pub text: Text,
    pub characters: Runs,
    pub paragraphs: Runs,
    pub names: FileNames,
    pub styles: Styles,
    pub lists: Lists,
    pub art: Art,
    pub sections: Vec<Section>,
    /// Footnotes and endnotes: where the text refers to them.
    pub notes: [Vec<u32>; 2],
    pub bookmarks: BTreeMap<u32, Vec<Bookmark>>,
    /// Places of shapes by character, counted from the start of the text or the headers.
    places: [HashMap<u32, (u32, Place)>; 2],
    /// Where the text boxes start, for the text and for headers.
    boxes: [Vec<u32>; 2],
}

/// What is collected on the way.
#[derive(Default)]
pub struct Output {
    pub pictures: Vec<(String, Vec<u8>)>,
    known: HashMap<u32, String>,
    pub drawings: u32,
    /// How many text boxes the current text is in.
    pub depth: u32,
    pub lost: BTreeSet<Lost>,
}

impl Output {
    /// Adds a picture and returns its name. Those from the store are only added once.
    pub fn add(&mut self, picture: &Picture, stored: Option<u32>) -> String {
        if let Some(name) = stored.and_then(|n| self.known.get(&n)) {
            return name.clone();
        }
        let number = self.pictures.len() + 1;
        let name = format!("media/image{number}.{}", picture.ending);
        self.pictures.push((name.clone(), picture.content.clone()));
        if let Some(stored) = stored {
            self.known.insert(stored, name.clone());
        }
        name
    }
}

impl Source {
    pub fn read(file: File) -> Result<Source, DocError> {
        let text = Text::read(&file)?;
        let lengths = file.lengths;
        if (text.units.len() as u64) < u64::from(lengths.main) {
            return Err(DocError::Invalid);
        }
        let mut names = FileNames::read(&file);
        let styles = Styles::read(&file, &mut names);
        let places = [Table::ShapesMain, Table::ShapesHeader].map(|table| {
            let table = Plc::read(file.table(table), 26);
            let found = table.iter();
            found
                .filter_map(|(at, _, record)| Some((at, Place::read(record)?)))
                .collect()
        });
        let refs = |table| Plc::read(file.table(table), 2);
        let notes = [Table::FootnoteRefs, Table::EndnoteRefs]
            .map(|table| refs(table).iter().map(|(at, _, _)| at).collect());
        let boxes = [Table::TextBoxesMain, Table::TextBoxesHeader]
            .map(|table| Plc::read(file.table(table), 22).at);
        Ok(Source {
            characters: Runs::characters(&file),
            paragraphs: Runs::paragraphs(&file),
            lists: Lists::read(&file),
            art: Art::read(&file),
            sections: section::read(&file),
            bookmarks: bookmarks(&file),
            names,
            styles,
            places,
            boxes,
            notes,
            text,
            file,
        })
    }

    /// First character of a text and the one after its last.
    fn range(&self, story: Story, notes: usize) -> (u32, u32) {
        let l = &self.file.lengths;
        let headers = l.main.saturating_add(l.footnotes);
        let end_notes = headers.saturating_add(l.headers).saturating_add(l.comments);
        let boxes = end_notes.saturating_add(l.endnotes);
        let (start, length) = match story {
            Story::Main => (0, l.main),
            Story::Note if notes == 0 => (l.main, l.footnotes),
            Story::Note => (end_notes, l.endnotes),
            Story::Header => (headers, l.headers),
            Story::Box { in_header: false } => (boxes, l.boxes),
            Story::Box { in_header: true } => (boxes.saturating_add(l.boxes), l.header_boxes),
        };
        let all = self.text.units.len() as u32;
        let start = start.min(all);
        (start, start.saturating_add(length).min(all))
    }

    /// The shape a character stands for.
    pub fn place(&self, story: Story, at: u32) -> Option<&(u32, Place)> {
        let (start, _) = self.range(story, 0);
        let places = &self.places[usize::from(story.in_header())];
        places.get(&at.checked_sub(start)?)
    }

    /// Start and end of the text in a box.
    pub fn text_box(&self, number: u32, in_header: bool) -> Option<(u32, u32)> {
        let boxes = &self.boxes[usize::from(in_header)];
        let index = number as usize - 1;
        let (start, limit) = self.range(Story::Box { in_header }, 0);
        let (from, to) = (boxes.get(index)?, boxes.get(index + 1)?);
        let (from, to) = (start.checked_add(*from)?, start.checked_add(*to)?);
        (from < to && to <= limit).then_some((from, to))
    }

    pub fn convert(&self) -> Converted {
        let mut out = Output::default();
        if self.file.lengths.comments > 0 {
            out.lost.insert(Lost::Comments);
        }
        let mut document = Part::new("document.xml", "document.main");
        let mut parts = Vec::new();
        let references = self.headers(&mut document, &mut parts, &mut out);
        let (start, end) = self.range(Story::Main, 0);
        let mut body = self.blocks(
            Story::Main,
            (start, end),
            &references,
            &mut document,
            &mut out,
        );
        let last = self.sections.len() - 1;
        body.push_str(&self.sections[last].to_xml(&references[last]));
        document.xml = format!(
            "<w:document {}><w:body>{body}</w:body></w:document>",
            namespaces()
        );
        for index in 0..2 {
            parts.extend(self.notes_part(index, &mut document, &mut out));
        }
        let mut styles = Part::new("styles.xml", "styles");
        styles.xml = self.styles.to_xml(&self.names);
        document.link("styles", &styles.name, false);
        parts.push(styles);
        if !self.lists.is_empty() {
            let mut lists = Part::new("numbering.xml", "numbering");
            lists.xml = self.lists.to_xml(&self.names);
            document.link("numbering", &lists.name, false);
            parts.push(lists);
        }
        let mut settings = Part::new("settings.xml", "settings");
        settings.xml = self.settings();
        document.link("settings", &settings.name, false);
        parts.push(settings);
        parts.insert(0, document);
        Converted {
            docx: write(&parts, &out.pictures),
            lost: out.lost.into_iter().collect(),
        }
    }

    /// Writes all headers and footers. Returns what each section refers to.
    fn headers(&self, document: &mut Part, parts: &mut Vec<Part>, out: &mut Output) -> Vec<String> {
        // Six separators of notes come first, then these six for every section.
        const KINDS: [(&str, &str); 6] = [
            ("header", "even"),
            ("header", "default"),
            ("footer", "even"),
            ("footer", "default"),
            ("header", "first"),
            ("footer", "first"),
        ];
        let (start, limit) = self.range(Story::Header, 0);
        let places = Plc::read(self.file.table(Table::Headers), 0).at;
        let mut references = vec![String::new(); self.sections.len()];
        for (index, reference) in references.iter_mut().enumerate() {
            for (offset, (kind, pages)) in KINDS.into_iter().enumerate() {
                let at = 6 + index * 6 + offset;
                let (Some(from), Some(to)) = (places.get(at), places.get(at + 1)) else {
                    break;
                };
                let (from, to) = (start.saturating_add(*from), start.saturating_add(*to));
                // Without text of its own, the section uses that of the one before.
                if from >= to || to > limit {
                    continue;
                }
                // The last mark only separates it from the next.
                let to = (to - 1).max(from + 1);
                let name = format!("{kind}{}.xml", parts.len() + 1);
                let mut part = Part::new(&name, kind);
                let content = self.blocks(Story::Header, (from, to), &[], &mut part, out);
                let tag = if kind == "header" { "w:hdr" } else { "w:ftr" };
                part.xml = format!("<{tag} {}>{content}</{tag}>", namespaces());
                let id = document.link(kind, &name, false);
                reference.push_str(&format!(
                    r#"<w:{kind}Reference w:type="{pages}" r:id="{id}"/>"#
                ));
                parts.push(part);
            }
        }
        references
    }

    /// Footnotes or endnotes.
    fn notes_part(&self, index: usize, document: &mut Part, out: &mut Output) -> Option<Part> {
        let count = self.notes[index].len();
        if count == 0 {
            return None;
        }
        let (table, kind, name, tag, root) = match index {
            0 => (
                Table::FootnoteTexts,
                "footnotes",
                "footnotes.xml",
                "w:footnote",
                "w:footnotes",
            ),
            _ => (
                Table::EndnoteTexts,
                "endnotes",
                "endnotes.xml",
                "w:endnote",
                "w:endnotes",
            ),
        };
        let (start, limit) = self.range(Story::Note, index);
        let places = Plc::read(self.file.table(table), 0).at;
        let mut part = Part::new(name, kind);
        let mut xml = format!(
            r#"<{root} {}><{tag} w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></{tag}><{tag} w:type="continuationSeparator" w:id="1"><w:p><w:r><w:continuationSeparator/></w:r></w:p></{tag}>"#,
            namespaces()
        );
        for note in 0..count {
            let at = |i: usize| places.get(i).map_or(limit, |p| start.saturating_add(*p));
            let (from, to) = (at(note).min(limit), at(note + 1).min(limit));
            let content = match from < to {
                true => self.blocks(Story::Note, (from, to), &[], &mut part, out),
                false => "<w:p/>".into(),
            };
            xml.push_str(&format!(
                r#"<{tag} w:id="{}">{content}</{tag}>"#,
                note + FIRST_NOTE
            ));
        }
        part.xml = format!("{xml}</{root}>");
        document.link(kind, name, false);
        Some(part)
    }

    /// The reference to a note, for a character in the text.
    pub fn note_reference(&self, at: u32) -> Option<String> {
        let kinds = ["w:footnoteReference", "w:endnoteReference"];
        kinds.iter().zip(&self.notes).find_map(|(kind, notes)| {
            let index = notes.iter().position(|n| *n == at)?;
            Some(format!(r#"<{kind} w:id="{}"/>"#, index + FIRST_NOTE))
        })
    }

    /// Whether a character is in the endnotes.
    pub fn is_endnote(&self, at: u32) -> bool {
        let (start, end) = self.range(Story::Note, 1);
        (start..end).contains(&at)
    }

    fn settings(&self) -> String {
        let data = self.file.table(Table::Settings);
        let even = match data.u8(0).unwrap_or(0) & 1 {
            0 => "",
            _ => "<w:evenAndOddHeaders/>",
        };
        let tab = data.u16(10).filter(|t| *t > 0).unwrap_or(720);
        // Word 97 knows no other way than to add the spacing of two paragraphs.
        let added = data.u8(512).is_none_or(|flags| flags & 4 != 0);
        let added = if added {
            "<w:doNotUseHTMLParagraphAutoSpacing/>"
        } else {
            ""
        };
        format!(
            r#"<w:settings xmlns:w="{W_NS}"><w:defaultTabStop w:val="{tab}"/>{even}<w:compat>{added}</w:compat></w:settings>"#
        )
    }
}

fn bookmarks(file: &File) -> BTreeMap<u32, Vec<Bookmark>> {
    let names = strings(file.table(Table::BookmarkNames));
    let starts = Plc::read(file.table(Table::BookmarkStarts), 4);
    let ends = Plc::read(file.table(Table::BookmarkEnds), 0).at;
    let mut found: BTreeMap<u32, Vec<Bookmark>> = BTreeMap::new();
    for (index, ((start, _, record), name)) in starts.iter().zip(names).enumerate() {
        let end = record.u16(0).and_then(|i| ends.get(usize::from(i)));
        let Some(end) = end.filter(|end| **end >= start && **end <= file.lengths.main) else {
            continue;
        };
        found
            .entry(start)
            .or_default()
            .push(Bookmark::Start(index, name));
        found.entry(*end).or_default().push(Bookmark::End(index));
    }
    found
}

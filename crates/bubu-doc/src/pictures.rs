//! The characters that stand for something else: pictures, shapes, notes and symbols.

use crate::body::Walk;
use crate::bytes::Bytes;
use crate::character::{Character, Names};
use crate::document::Story;
use crate::drawing::{self, PICTURE_FRAME};
use crate::props::escape;
use crate::{art, Lost};

/// Text boxes can hold shapes, but not without end.
const MAX_DEPTH: u32 = 8;

impl Walk<'_> {
    /// What a character stands for.
    pub fn special(&mut self, unit: u16, character: &Character, at: u32) -> Option<String> {
        let source = self.source;
        match unit {
            1 if character.is_object => {
                self.out.lost.insert(Lost::Objects);
                None
            }
            1 => self.inline_picture(character.place?),
            2 => match self.story {
                Story::Main => source.note_reference(at),
                Story::Note if source.is_endnote(at) => Some("<w:endnoteRef/>".into()),
                Story::Note => Some("<w:footnoteRef/>".into()),
                _ => None,
            },
            8 => self.shape(at),
            0x28 => {
                let (font, code) = character.symbol?;
                let font = source.names.font(font)?;
                Some(format!(
                    r#"<w:sym w:font="{}" w:char="{code:04X}"/>"#,
                    escape(font)
                ))
            }
            _ => None,
        }
    }

    fn inline_picture(&mut self, place: u32) -> Option<String> {
        const NAMED: i16 = 0x66;
        const TWIPS: i64 = 635;
        let data = self.source.file.data.get(place as usize..)?;
        let data = data.get(..data.u32(0)? as usize)?;
        let mut at = usize::from(data.u16(4)?);
        if data.i16(6)? == NAMED {
            at += 1 + usize::from(data.u8(at)?);
        }
        let content = data.get(at..)?;
        // What is cut off, which Word itself leaves at 0 and takes from the size.
        let cut = |at: usize| data.i16(at).map(i64::from);
        let size = |goal: usize, scale: usize, cut: i64| {
            let goal = i64::from(data.i16(goal)?) - cut;
            Some(goal * i64::from(data.u16(scale)?) * TWIPS / 1000)
        };
        let width = size(28, 32, cut(36)? + cut(40)?)?;
        let height = size(30, 34, cut(38)? + cut(42)?)?;
        let first = art::records(content).next()?;
        let shape = art::read_shape(first.body, &mut 0).unwrap_or_default();
        let rest = content.get(8 + first.body.len()..).unwrap_or_default();
        let found = art::first_picture(rest, &self.source.file.main);
        let (picture, stored) = match (&found, shape.picture()) {
            (Some(picture), _) => (picture, None),
            (None, Some(number)) => (self.source.art.picture(number)?, Some(number)),
            _ => {
                // An empty frame shows nothing in Word either.
                const LINKED_FILE: u16 = 0x105;
                if shape.kind != PICTURE_FRAME || shape.option(LINKED_FILE).is_some() {
                    self.out.lost.insert(Lost::Shapes);
                }
                return None;
            }
        };
        let name = self.out.add(picture, stored);
        let link = self.part.link("image", &name, false);
        self.out.drawings += 1;
        let number = self.out.drawings;
        // Turned by 90 degrees, it is stored as wide as it looks, not as it was.
        let [left, top, right, bottom] = shape.upright([0, 0, width as i32, height as i32]);
        let size = (i64::from(right - left), i64::from(bottom - top));
        Some(drawing::picture(&link, number, size, &shape, None))
    }

    /// A shape that has a place of its own on the page.
    fn shape(&mut self, at: u32) -> Option<String> {
        let source = self.source;
        let in_header = self.story.in_header();
        let (id, place) = source.place(self.story, at)?;
        let shape = source.art.shape(*id, in_header)?;
        if shape.kind == PICTURE_FRAME && shape.children.is_empty() {
            let Some(picture) = shape.picture().and_then(|n| source.art.picture(n)) else {
                self.out.lost.insert(Lost::Shapes);
                return None;
            };
            let name = self.out.add(picture, shape.picture());
            let link = self.part.link("image", &name, false);
            self.out.drawings += 1;
            return Some(drawing::picture(
                &link,
                self.out.drawings,
                (0, 0),
                shape,
                Some(place),
            ));
        }
        if !drawing::is_known(shape) || self.out.depth >= MAX_DEPTH {
            self.out.lost.insert(Lost::Shapes);
            return None;
        }
        self.out.depth += 1;
        let shared = std::cell::RefCell::new((&mut *self.part, &mut *self.out));
        let xml = drawing::shape(
            shape,
            place,
            &mut |number| match source.text_box(number, in_header) {
                Some(range) => {
                    let (part, out) = &mut *shared.borrow_mut();
                    source.blocks(Story::Box { in_header }, range, &[], part, out)
                }
                None => "<w:p/>".into(),
            },
            &mut |number| {
                let picture = source.art.picture(number)?;
                let (part, out) = &mut *shared.borrow_mut();
                let name = out.add(picture, Some(number));
                Some(part.link("image", &name, false))
            },
        );
        self.out.depth -= 1;
        Some(xml)
    }
}

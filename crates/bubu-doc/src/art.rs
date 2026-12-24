//! Drawings: a tree of records with shapes, and a store with the pictures they show.

use std::collections::HashMap;
use std::io::Read;

use crate::bytes::Bytes;
use crate::file::{File, Table};

const STORE: u16 = 0xF001;
const DRAWING: u16 = 0xF002;
const GROUP: u16 = 0xF003;
const SHAPE: u16 = 0xF004;
const STORED: u16 = 0xF007;
const GROUP_FRAME: u16 = 0xF009;
const SHAPE_HEAD: u16 = 0xF00A;
const OPTIONS: u16 = 0xF00B;
const CHILD_FRAME: u16 = 0xF00F;
const MORE_OPTIONS: u16 = 0xF122;
const MAX_DEPTH: u32 = 16;
/// Upper bound for one picture after unpacking.
const MAX_PICTURE: u64 = 256 * 1024 * 1024;

pub struct Record<'a> {
    pub kind: u16,
    instance: u16,
    pub body: &'a [u8],
}

/// The records next to each other in `data`.
pub fn records(mut data: &[u8]) -> impl Iterator<Item = Record<'_>> {
    std::iter::from_fn(move || {
        let head = data.u16(0)?;
        let length = data.u32(4)? as usize;
        let record = Record {
            kind: data.u16(2)?,
            instance: head >> 4,
            body: data.part(8, length)?,
        };
        data = &data[8 + length..];
        Some(record)
    })
}

/// A picture as it goes into the package.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Picture {
    pub ending: &'static str,
    pub content: Vec<u8>,
}

#[derive(Clone, Default, Debug)]
pub struct Shape {
    pub id: u32,
    pub kind: u16,
    pub flags: u32,
    pub options: HashMap<u16, u32>,
    /// Coordinates the shapes of a group are measured in, or the place in such a group:
    /// left, top, right and bottom.
    pub frame: [i32; 4],
    pub own_frame: [i32; 4],
    pub children: Vec<Shape>,
    /// Higher ones cover lower ones.
    pub order: u32,
}

impl Shape {
    pub fn option(&self, id: u16) -> Option<u32> {
        self.options.get(&id).copied()
    }

    /// Clockwise turn in degrees.
    pub fn turn(&self) -> f64 {
        f64::from(self.option(4).unwrap_or(0) as i32) / 65536.0
    }

    /// The frame before the turn. A shape that lies on its side is stored with the frame
    /// it takes up after it.
    pub fn upright(&self, frame: [i32; 4]) -> [i32; 4] {
        if !(45.0..135.0).contains(&self.turn().rem_euclid(180.0)) {
            return frame;
        }
        let [left, top, right, bottom] = frame.map(i64::from);
        let (across, down) = (left + right, top + bottom);
        let (width, height) = (bottom - top, right - left);
        [across - width, down - height, across + width, down + height]
            .map(|twice| i32::try_from(twice / 2).unwrap_or(0))
    }

    pub fn is_flipped_across(&self) -> bool {
        self.flags & 0x40 != 0
    }

    pub fn is_flipped_down(&self) -> bool {
        self.flags & 0x80 != 0
    }

    /// One switch of a group of 16, each of which says whether it counts.
    pub fn switch(&self, id: u16, bit: u32) -> Option<bool> {
        let value = self.option(id)?;
        (value >> (16 + bit) & 1 != 0).then_some(value >> bit & 1 != 0)
    }

    /// Number of the picture in the store, counting from one.
    pub fn picture(&self) -> Option<u32> {
        self.option(0x104).filter(|n| *n > 0)
    }

    /// Which text box holds the text of the shape, counting from one.
    pub fn text(&self) -> Option<u32> {
        self.option(0x80).map(|v| v >> 16).filter(|n| *n > 0)
    }
}

#[derive(Default)]
pub struct Art {
    pictures: Vec<Option<Picture>>,
    /// Those of the text and those of headers, by number.
    shapes: [HashMap<u32, Shape>; 2],
}

impl Art {
    pub fn read(file: &File) -> Art {
        let mut art = Art::default();
        let data = file.table(Table::Drawings);
        // The first record is about the whole file, with the store inside.
        let mut at = 0;
        if let Some(record) = records(data).next() {
            at = 8 + record.body.len();
            let store = records(record.body).find(|r| r.kind == STORE);
            for entry in store.iter().flat_map(|s| records(s.body)) {
                art.pictures.push(stored(&entry, &file.main));
            }
        }
        let mut order = 0;
        while let Some(place) = data.u8(at) {
            let Some(record) = data.get(at + 1..).and_then(|d| records(d).next()) else {
                break;
            };
            at += 9 + record.body.len();
            if record.kind != DRAWING {
                continue;
            }
            let shapes = &mut art.shapes[usize::from(place == 1)];
            for group in records(record.body).filter(|r| r.kind == GROUP) {
                let found = read_group(group.body, &mut order, 0);
                for shape in found.map(|g| g.children).unwrap_or_default() {
                    shapes.insert(shape.id, shape);
                }
            }
        }
        art
    }

    pub fn shape(&self, id: u32, in_header: bool) -> Option<&Shape> {
        self.shapes[usize::from(in_header)].get(&id)
    }

    pub fn picture(&self, number: u32) -> Option<&Picture> {
        self.pictures.get(number as usize - 1)?.as_ref()
    }
}

/// The first shape of a group describes the group itself.
fn read_group(data: &[u8], order: &mut u32, depth: u32) -> Option<Shape> {
    if depth > MAX_DEPTH {
        return None;
    }
    let mut group: Option<Shape> = None;
    for record in records(data) {
        let shape = match record.kind {
            GROUP => read_group(record.body, order, depth + 1),
            SHAPE => read_shape(record.body, order),
            _ => None,
        };
        match (&mut group, shape) {
            (Some(group), Some(shape)) => group.children.push(shape),
            (None, shape) => group = shape,
            _ => {}
        }
    }
    group
}

pub fn read_shape(data: &[u8], order: &mut u32) -> Option<Shape> {
    let mut shape = Shape::default();
    *order += 1;
    shape.order = *order;
    let frame = |body: &[u8]| {
        let side = |i: usize| body.i32(i * 4).unwrap_or(0);
        [side(0), side(1), side(2), side(3)]
    };
    for record in records(data) {
        match record.kind {
            SHAPE_HEAD => {
                shape.kind = record.instance;
                shape.id = record.body.u32(0)?;
                shape.flags = record.body.u32(4)?;
            }
            GROUP_FRAME => shape.own_frame = frame(record.body),
            CHILD_FRAME => shape.frame = frame(record.body),
            OPTIONS | MORE_OPTIONS => {
                for index in 0..usize::from(record.instance) {
                    let (Some(id), Some(value)) =
                        (record.body.u16(index * 6), record.body.u32(index * 6 + 2))
                    else {
                        break;
                    };
                    shape.options.insert(id & 0x3FFF, value);
                }
            }
            _ => {}
        }
    }
    Some(shape)
}

/// An entry of the store. The picture is inside, or somewhere in the main stream.
fn stored(entry: &Record, main: &[u8]) -> Option<Picture> {
    if entry.kind != STORED {
        return picture(entry);
    }
    let name = usize::from(entry.body.u8(33)?);
    if let Some(inside) = entry.body.get(36 + name..).and_then(|d| records(d).next()) {
        return picture(&inside);
    }
    let at = entry.body.u32(28)? as usize;
    picture(&records(main.get(at..)?).next()?)
}

/// The first picture among records that follow a shape in the text.
pub fn first_picture(data: &[u8], main: &[u8]) -> Option<Picture> {
    records(data).find_map(|record| stored(&record, main))
}

fn picture(record: &Record) -> Option<Picture> {
    // An odd kind means that a second checksum comes before the picture.
    let twice = match record.kind {
        0xF01A => record.instance == 0x3D5,
        0xF01B => record.instance == 0x217,
        0xF01D | 0xF02A => matches!(record.instance, 0x46B | 0x6E3),
        0xF01E => record.instance == 0x6E1,
        0xF01F => record.instance == 0x7A9,
        0xF029 => record.instance == 0x6E5,
        _ => return None,
    };
    let start = if twice { 32 } else { 16 };
    let body = record.body.get(start..)?;
    let (ending, content) = match record.kind {
        0xF01A => ("emf", metafile(body)?),
        0xF01B => ("wmf", placeable(body, metafile(body)?)),
        0xF01D | 0xF02A => ("jpeg", body.get(1..)?.to_vec()),
        0xF01E => ("png", body.get(1..)?.to_vec()),
        0xF01F => ("bmp", bitmap(body.get(1..)?)?),
        _ => ("tiff", body.get(1..)?.to_vec()),
    };
    Some(Picture { ending, content })
}

fn metafile(body: &[u8]) -> Option<Vec<u8>> {
    const HEAD: usize = 34;
    let content = body.get(HEAD..)?;
    if body.u8(32)? != 0 {
        return Some(content.to_vec());
    }
    let mut out = Vec::new();
    let unpacked = flate2::read::ZlibDecoder::new(content);
    unpacked.take(MAX_PICTURE).read_to_end(&mut out).ok()?;
    Some(out)
}

/// Old metafiles only say how large they are in a header the store leaves out.
fn placeable(head: &[u8], content: Vec<u8>) -> Vec<u8> {
    const KEY: u32 = 0x9AC6_CDD7;
    if content.as_slice().u32(0) == Some(KEY) {
        return content;
    }
    let side = |i: usize| head.i32(4 + i * 4).unwrap_or(0) as i16 as u16;
    let mut words = vec![
        0xCDD7,
        0x9AC6,
        0,
        side(0),
        side(1),
        side(2),
        side(3),
        1440,
        0,
        0,
    ];
    words.push(words.iter().fold(0, |sum, word| sum ^ word));
    let mut out: Vec<u8> = words.iter().flat_map(|w| w.to_le_bytes()).collect();
    out.extend(content);
    out
}

/// Bitmaps are kept without the header a file needs.
fn bitmap(body: &[u8]) -> Option<Vec<u8>> {
    const FILE_HEAD: usize = 14;
    let head = body.u32(0)? as usize;
    let depth = body.u16(if head == 12 { 10 } else { 14 })?;
    let entry = if head == 12 { 3 } else { 4 };
    let used = if head == 12 {
        0
    } else {
        body.u32(32)? as usize
    };
    let masks = if head == 40 && body.u32(16)? == 3 {
        12
    } else {
        0
    };
    let colors = match (used, depth) {
        (0, 1..=8) => 1 << depth,
        (used, _) => used.min(256),
    };
    let start = FILE_HEAD + head.min(body.len()) + masks + colors * entry;
    let mut out = b"BM".to_vec();
    out.extend(((FILE_HEAD + body.len()) as u32).to_le_bytes());
    out.extend([0; 4]);
    out.extend((start as u32).to_le_bytes());
    out.extend(body);
    Some(out)
}

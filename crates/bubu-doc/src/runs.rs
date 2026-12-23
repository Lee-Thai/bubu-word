//! Which formatting belongs to which place in the main stream.

use crate::bytes::{Bytes, Plc};
use crate::file::{File, Table};
use crate::sprm::sprms;

const PAGE: usize = 512;

/// Formatting of a stretch of the main stream.
struct Run {
    start: u32,
    end: u32,
    style: u16,
    changes: Vec<u8>,
}

/// Runs in the order of their places.
pub struct Runs(Vec<Run>);

/// What a lookup found, and where it ends.
pub struct Found<'a> {
    pub end: u32,
    pub style: u16,
    pub changes: &'a [u8],
}

impl Runs {
    pub fn characters(file: &File) -> Runs {
        read(file, Table::CharRuns, |page, index, count| {
            let at = usize::from(page.u8((count + 1) * 4 + index)?) * 2;
            let length = usize::from(page.u8(at)?);
            (at > 0).then_some(())?;
            Some((0, page.part(at + 1, length)?.to_vec()))
        })
    }

    pub fn paragraphs(file: &File) -> Runs {
        read(file, Table::Paragraphs, |page, index, count| {
            let mut at = usize::from(page.u8((count + 1) * 4 + index * 13)?) * 2;
            (at > 0).then_some(())?;
            let mut length = usize::from(page.u8(at)?) * 2;
            if length == 0 {
                at += 1;
                length = usize::from(page.u8(at)?) * 2 + 1;
            }
            let content = page.part(at + 1, length.checked_sub(1)?)?;
            let changes = with_far(content.get(2..)?, &file.data);
            Some((content.u16(0)?, changes))
        })
    }

    pub fn find(&self, offset: u32) -> Found<'_> {
        let index = self.0.partition_point(|r| r.end <= offset);
        match self.0.get(index) {
            Some(run) if run.start <= offset => Found {
                end: run.end,
                style: run.style,
                changes: &run.changes,
            },
            next => Found {
                end: next.map_or(u32::MAX, |r| r.start),
                style: 0,
                changes: &[],
            },
        }
    }
}

type Entry = Option<(u16, Vec<u8>)>;

fn read(file: &File, table: Table, entry: impl Fn(&[u8], usize, usize) -> Entry) -> Runs {
    let mut runs = Vec::new();
    for (_, _, record) in Plc::read(file.table(table), 4).iter() {
        let number = (record.u32(0).unwrap_or(0) & 0x3F_FFFF) as usize;
        let Some(page) = file.main.part(number * PAGE, PAGE) else {
            continue;
        };
        let count = usize::from(page[PAGE - 1]);
        for index in 0..count {
            let (Some(start), Some(end)) = (page.u32(index * 4), page.u32(index * 4 + 4)) else {
                break;
            };
            let (style, changes) = entry(page, index, count).unwrap_or_default();
            if start < end {
                runs.push(Run {
                    start,
                    end,
                    style,
                    changes,
                });
            }
        }
    }
    runs.sort_by_key(|r| r.start);
    Runs(runs)
}

/// Lists that are too long for a page are kept in the data stream.
fn with_far(changes: &[u8], data: &[u8]) -> Vec<u8> {
    let far = |code: u16| matches!(code, 0x6645 | 0x6646 | 0x646B);
    let mut all = Vec::new();
    for sprm in sprms(changes).filter(|s| far(s.code)) {
        let at = sprm.long() as usize;
        let length = data.u16(at).map_or(0, usize::from);
        all.extend(data.part(at.saturating_add(2), length).unwrap_or_default());
    }
    all.extend(changes);
    all
}

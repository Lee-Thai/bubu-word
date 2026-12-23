//! Sections: the paper, its margins, and the borders and columns of the page.

use crate::bytes::{Bytes, Plc};
use crate::file::{File, Table};
use crate::look::Line;
use crate::sprm::sprms;

pub struct Section {
    /// The character after the last one.
    pub end: u32,
    changes: Vec<u8>,
}

pub fn read(file: &File) -> Vec<Section> {
    let table = Plc::read(file.table(Table::Sections), 12);
    let sections = table.iter().map(|(_, end, record)| {
        let changes = record.u32(2).and_then(|at| {
            let at = at as usize;
            let length = file.main.u16(at)?;
            file.main.part(at + 2, usize::from(length))
        });
        Section {
            end,
            changes: changes.unwrap_or_default().to_vec(),
        }
    });
    let mut sections: Vec<Section> = sections.collect();
    if sections.is_empty() {
        sections.push(Section {
            end: file.lengths.main,
            changes: vec![],
        });
    }
    sections
}

impl Section {
    /// `references` are the headers and footers of the section.
    pub fn to_xml(&self, references: &str) -> String {
        // What Word uses unless the file says otherwise.
        let (mut width, mut height, mut landscape) = (12240, 15840, false);
        let (mut top, mut bottom, mut left, mut right) = (1440, 1440, 1800, 1800);
        let (mut header, mut footer, mut gutter) = (720, 720, 0);
        let mut kind = "nextPage";
        let mut title = false;
        let (mut columns, mut gap, mut even, mut divider) = (1u32, 720, true, false);
        let mut widths: Vec<(u16, u16)> = Vec::new();
        let (mut format, mut start, mut restart) = ("decimal", 1, false);
        let mut align = "";
        let mut borders: [Option<Line>; 4] = [None, None, None, None];
        let mut placement = 0;
        let mut pitch = (0, 0);
        for sprm in sprms(&self.changes) {
            let value = sprm.int();
            match sprm.code {
                0x3009 => {
                    kind = match sprm.byte() {
                        0 => "continuous",
                        1 => "nextColumn",
                        3 => "evenPage",
                        4 => "oddPage",
                        _ => "nextPage",
                    }
                }
                0x300A => title = sprm.is_on(),
                0x500B => columns = u32::from(sprm.word()).min(44) + 1,
                0x900C => gap = value,
                0x3005 => even = sprm.is_on(),
                0x3019 => divider = sprm.is_on(),
                0xF203 | 0xF204 => {
                    let index = usize::from(sprm.byte());
                    if index < 45 {
                        widths.resize(widths.len().max(index + 1), (0, 0));
                        let value = sprm.value.u16(1).unwrap_or(0);
                        match sprm.code {
                            0xF203 => widths[index].0 = value,
                            _ => widths[index].1 = value,
                        }
                    }
                }
                0x300E => {
                    format = match sprm.byte() {
                        1 => "upperRoman",
                        2 => "lowerRoman",
                        3 => "upperLetter",
                        4 => "lowerLetter",
                        _ => "decimal",
                    }
                }
                0x3011 => restart = sprm.is_on(),
                0x501C => start = u32::from(sprm.word()),
                0x7044 => start = sprm.long(),
                0x301A => {
                    align = match sprm.byte() {
                        1 => "center",
                        2 => "both",
                        3 => "bottom",
                        _ => "",
                    }
                }
                0x301D => landscape = sprm.byte() == 2,
                0xB01F => width = i32::from(sprm.word()),
                0xB020 => height = i32::from(sprm.word()),
                0xB021 => left = i32::from(sprm.word()),
                0xB022 => right = i32::from(sprm.word()),
                0x9023 => top = value,
                0x9024 => bottom = value,
                0xB025 => gutter = i32::from(sprm.word()),
                0xB017 => header = i32::from(sprm.word()),
                0xB018 => footer = i32::from(sprm.word()),
                0x702B..=0x702E => {
                    borders[usize::from(sprm.code - 0x702B)] = Line::short(sprm.value)
                }
                0xD234..=0xD237 => {
                    borders[usize::from(sprm.code - 0xD234)] = Line::long(sprm.value)
                }
                0x522F => placement = sprm.word(),
                0x5032 => pitch.0 = sprm.word(),
                0x9031 => pitch.1 = sprm.word(),
                _ => {}
            }
        }
        let mut xml = format!(r#"<w:sectPr>{references}<w:type w:val="{kind}"/>"#);
        let orient = if landscape {
            r#" w:orient="landscape""#
        } else {
            ""
        };
        xml.push_str(&format!(
            r#"<w:pgSz w:w="{width}" w:h="{height}"{orient}/><w:pgMar w:top="{top}" w:right="{right}" w:bottom="{bottom}" w:left="{left}" w:header="{header}" w:footer="{footer}" w:gutter="{gutter}"/>"#
        ));
        xml.push_str(&page_borders(&borders, placement));
        if format != "decimal" || restart {
            let start = match restart {
                true => format!(r#" w:start="{start}""#),
                false => String::new(),
            };
            xml.push_str(&format!(r#"<w:pgNumType w:fmt="{format}"{start}/>"#));
        }
        let divider = if divider { r#" w:sep="1""# } else { "" };
        let inner: String = match even || columns < 2 {
            true => String::new(),
            false => widths
                .iter()
                .take(columns as usize)
                .map(|(w, space)| format!(r#"<w:col w:w="{w}" w:space="{space}"/>"#))
                .collect(),
        };
        let equal = if inner.is_empty() {
            ""
        } else {
            r#" w:equalWidth="0""#
        };
        xml.push_str(&format!(
            r#"<w:cols w:num="{columns}"{divider} w:space="{gap}"{equal}>{inner}</w:cols>"#
        ));
        if !align.is_empty() {
            xml.push_str(&format!(r#"<w:vAlign w:val="{align}"/>"#));
        }
        if title {
            xml.push_str("<w:titlePg/>");
        }
        if let (1..=3, 1..) = pitch {
            let kind = ["linesAndChars", "lines", "snapToChars"][usize::from(pitch.0) - 1];
            xml.push_str(&format!(
                r#"<w:docGrid w:type="{kind}" w:linePitch="{}"/>"#,
                pitch.1
            ));
        }
        xml.push_str("</w:sectPr>");
        xml
    }
}

fn page_borders(borders: &[Option<Line>; 4], placement: u16) -> String {
    let lines: String = ["w:top", "w:left", "w:bottom", "w:right"]
        .iter()
        .zip(borders)
        .filter_map(|(name, line)| Some(line.as_ref().filter(|l| !l.is_none())?.to_xml(name)))
        .collect();
    if lines.is_empty() {
        return lines;
    }
    let pages = ["allPages", "firstPage", "notFirstPage"]
        .get(usize::from(placement & 7))
        .unwrap_or(&"allPages");
    let behind = if placement >> 3 & 3 == 1 {
        "back"
    } else {
        "front"
    };
    let from = if placement >> 5 & 7 == 1 {
        "page"
    } else {
        "text"
    };
    format!(
        r#"<w:pgBorders w:zOrder="{behind}" w:display="{pages}" w:offsetFrom="{from}">{lines}</w:pgBorders>"#
    )
}

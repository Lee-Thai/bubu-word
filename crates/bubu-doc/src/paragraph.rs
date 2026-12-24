//! Formatting of paragraphs.

use std::collections::BTreeMap;

use crate::bytes::Bytes;
use crate::look::{Line, Shade};
use crate::props::{Props, PARAGRAPH};
use crate::sprm::{sprms, Sprm};

/// Marks a tab stop that takes away one of the style.
const CLEARED: u8 = u8::MAX;

#[derive(Clone)]
pub struct Paragraph {
    pub props: Props,
    /// Tab stops by position, with their kind.
    tabs: BTreeMap<i16, u8>,
    in_table: bool,
    depth: Option<u32>,
    /// The mark at the end closes a row of a table.
    pub ends_row: bool,
    /// The mark closes a cell of a table inside another.
    pub ends_inner_cell: bool,
}

impl Paragraph {
    pub fn new() -> Paragraph {
        Paragraph {
            props: Props::new(PARAGRAPH),
            tabs: BTreeMap::new(),
            in_table: false,
            depth: None,
            ends_row: false,
            ends_inner_cell: false,
        }
    }

    /// How many tables the paragraph is in.
    pub fn depth(&self) -> u32 {
        match self.depth {
            Some(depth) if depth > 0 => depth,
            _ => u32::from(self.in_table),
        }
    }

    pub fn apply(&mut self, changes: &[u8]) {
        for sprm in sprms(changes) {
            self.apply_one(&sprm);
        }
        if !self.tabs.is_empty() {
            let tabs = self.tabs.iter().map(|(at, kind)| tab_xml(*at, *kind));
            self.props.content("w:tabs", tabs.collect());
        }
    }

    fn apply_one(&mut self, sprm: &Sprm) {
        let p = &mut self.props;
        match sprm.code {
            0x2403 | 0x2461 => p.val(
                "w:jc",
                match sprm.byte() {
                    1 => "center",
                    2 => "right",
                    3 => "both",
                    4 => "distribute",
                    _ => "left",
                },
            ),
            0x2405 => p.flag("w:keepLines", sprm.is_on()),
            0x2406 => p.flag("w:keepNext", sprm.is_on()),
            0x2407 => p.flag("w:pageBreakBefore", sprm.is_on()),
            0x2431 => p.flag("w:widowControl", sprm.is_on()),
            0x240C => p.flag("w:suppressLineNumbers", sprm.is_on()),
            0x242A => p.flag("w:suppressAutoHyphens", sprm.is_on()),
            0x2441 if sprm.is_on() => p.flag("w:bidi", true),
            0x2441 => p.remove("w:bidi"),
            0x2448 => p.flag("w:adjustRightInd", sprm.is_on()),
            0x2447 => p.flag("w:snapToGrid", sprm.is_on()),
            0x246D => p.flag("w:contextualSpacing", sprm.is_on()),
            0x2470 => p.flag("w:mirrorIndents", sprm.is_on()),
            0x260A => p.val("w:numPr/w:ilvl", sprm.byte().min(8)),
            // Numbers from 0xF801 on belong to paragraphs that lost their list.
            0x460B => match sprm.word() {
                id @ 0..=0x7FE => p.val("w:numPr/w:numId", id),
                _ => p.val("w:numPr/w:numId", 0),
            },
            0x2640 => p.val("w:outlineLvl", sprm.byte().min(9)),
            0x840F | 0x845E => p.attr("w:ind", "w:left", sprm.int()),
            0x840E | 0x845D => p.attr("w:ind", "w:right", sprm.int()),
            0x8411 | 0x8460 => {
                p.drop_attr("w:ind", "w:firstLine");
                p.drop_attr("w:ind", "w:hanging");
                match sprm.int() {
                    v if v < 0 => p.attr("w:ind", "w:hanging", -v),
                    v => p.attr("w:ind", "w:firstLine", v),
                }
            }
            0x6412 => line_spacing(p, sprm),
            0xA413 => p.attr("w:spacing", "w:before", sprm.word()),
            0xA414 => p.attr("w:spacing", "w:after", sprm.word()),
            0x245B => p.attr("w:spacing", "w:beforeAutospacing", sprm.byte()),
            0x245C => p.attr("w:spacing", "w:afterAutospacing", sprm.byte()),
            0xC60D => self.change_tabs(sprm.value, 2),
            0xC615 => self.change_tabs(sprm.value, 4),
            0x2416 => self.in_table = sprm.is_on(),
            0x2417 | 0x244C => self.ends_row = sprm.is_on(),
            0x244B => self.ends_inner_cell = sprm.is_on(),
            0x6649 => self.depth = Some(sprm.long()),
            0x6424..=0x6428 | 0x6629 | 0xC64E..=0xC653 => {
                let names = ["top", "left", "bottom", "right", "between", "bar"];
                let (index, line) = match sprm.code {
                    0x6629 => (5, Line::short(sprm.value)),
                    code @ 0xC64E..=0xC653 => (code - 0xC64E, Line::long(sprm.value)),
                    code => (code - 0x6424, Line::short(sprm.value)),
                };
                let name = format!("w:pBdr/w:{}", names[usize::from(index)]);
                match line {
                    Some(line) => p.attrs(&name, line.attrs()),
                    None => p.remove(&name),
                }
            }
            0x442D | 0xC64D => {
                let shade = match sprm.code {
                    0x442D => Shade::short(sprm.word()),
                    _ => Shade::long(sprm.value),
                };
                match shade {
                    Some(shade) => p.attrs("w:shd", shade.attrs()),
                    None => p.remove("w:shd"),
                }
            }
            0x8418 | 0x8419 | 0x841A | 0x261B | 0x442B | 0x842E | 0x842F | 0x2423 => {
                frame(p, sprm);
            }
            _ => {}
        }
    }

    /// `wide` is the size of an entry for a stop that goes away.
    fn change_tabs(&mut self, value: &[u8], wide: usize) {
        let Some(deleted) = value.u8(0).map(usize::from) else {
            return;
        };
        for at in (0..deleted).filter_map(|i| value.i16(1 + i * 2)) {
            self.tabs.insert(at, CLEARED);
        }
        let start = 1 + deleted * wide;
        let added = value.u8(start).map_or(0, usize::from);
        for index in 0..added {
            let at = value.i16(start + 1 + index * 2);
            let kind = value.u8(start + 1 + added * 2 + index);
            if let (Some(at), Some(kind)) = (at, kind) {
                self.tabs.insert(at, kind & 0x3F);
            }
        }
    }
}

fn tab_xml(at: i16, kind: u8) -> String {
    if kind == CLEARED {
        return format!(r#"<w:tab w:val="clear" w:pos="{at}"/>"#);
    }
    let align = match kind & 7 {
        1 => "center",
        2 => "right",
        3 => "decimal",
        4 => "bar",
        _ => "left",
    };
    let leader = match kind >> 3 {
        1 => r#" w:leader="dot""#,
        2 => r#" w:leader="hyphen""#,
        3 => r#" w:leader="underscore""#,
        4 => r#" w:leader="heavy""#,
        5 => r#" w:leader="middleDot""#,
        _ => "",
    };
    format!(r#"<w:tab w:val="{align}"{leader} w:pos="{at}"/>"#)
}

fn line_spacing(p: &mut Props, sprm: &Sprm) {
    let value = sprm.int();
    let (value, rule) = match sprm.value.i16(2) {
        Some(1) if value > 0 => (value, "auto"),
        Some(1) => (240, "auto"),
        _ if value < 0 => (-value, "exact"),
        _ if value > 0 => (value, "atLeast"),
        _ => (240, "auto"),
    };
    p.attr("w:spacing", "w:line", value);
    p.attr("w:spacing", "w:lineRule", rule);
}

/// Text in a frame, which stands beside the other text.
fn frame(p: &mut Props, sprm: &Sprm) {
    const NAME: &str = "w:framePr";
    // Small negative places stand for words such as "center".
    let place = |v: i32, names: [&'static str; 5]| match v {
        0 | -4 | -8 | -12 | -16 | -20 => names.get((-v / 4) as usize).copied(),
        _ => None,
    };
    match sprm.code {
        0x841A => p.attr(NAME, "w:w", sprm.word()),
        0x442B => {
            let (height, exact) = (sprm.word() & 0x7FFF, sprm.word() & 0x8000 == 0);
            if height > 0 {
                p.attr(NAME, "w:h", height);
                p.attr(NAME, "w:hRule", if exact { "exact" } else { "atLeast" });
            }
        }
        0x842E => p.attr(NAME, "w:vSpace", sprm.word()),
        0x842F => p.attr(NAME, "w:hSpace", sprm.word()),
        0x2423 => {
            let wrap = match sprm.byte() {
                1 => "notBeside",
                2 => "around",
                3 => "none",
                4 => "tight",
                5 => "through",
                _ => "auto",
            };
            p.attr(NAME, "w:wrap", wrap);
        }
        0x261B => {
            let vertical = ["margin", "page", "text"].get(usize::from(sprm.byte() >> 4 & 3));
            let across = ["text", "margin", "page"].get(usize::from(sprm.byte() >> 6));
            p.attr(NAME, "w:vAnchor", vertical.unwrap_or(&"text"));
            p.attr(NAME, "w:hAnchor", across.unwrap_or(&"text"));
        }
        0x8418 => match place(sprm.int(), ["left", "center", "right", "inside", "outside"]) {
            Some(name) if sprm.int() != 0 => p.attr(NAME, "w:xAlign", name),
            _ => p.attr(NAME, "w:x", sprm.int()),
        },
        0x8419 => match place(sprm.int(), ["inline", "top", "center", "bottom", "inside"]) {
            Some(name) if sprm.int() != 0 => p.attr(NAME, "w:yAlign", name),
            _ => p.attr(NAME, "w:y", sprm.int()),
        },
        _ => {}
    }
}

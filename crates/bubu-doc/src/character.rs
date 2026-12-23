//! Formatting of characters.

use crate::bytes::Bytes;
use crate::look::{color, highlight, rgb, Line, Shade};
use crate::props::{Props, RUN};
use crate::sprm::{sprms, Sprm};

/// What the formatting refers to elsewhere in the file.
pub trait Names {
    fn font(&self, index: u16) -> Option<&str>;
    fn style_id(&self, index: u16) -> Option<&str>;
    fn author(&self, index: u16) -> String;
}

/// A change to the text that is still to be accepted.
#[derive(Clone, Default, PartialEq, Eq, Debug)]
pub struct Revision {
    pub author: String,
    pub date: Option<String>,
}

#[derive(Clone)]
pub struct Character {
    pub props: Props,
    /// The character stands for something, such as a picture.
    pub special: bool,
    /// Where that is in the data stream.
    pub place: Option<u32>,
    /// `place` is not a picture but settings of a form field or a link.
    pub is_data: bool,
    pub is_object: bool,
    /// Font and character of a symbol.
    pub symbol: Option<(u16, u16)>,
    pub is_inserted: bool,
    pub insertion: Revision,
    pub is_deleted: bool,
    pub deletion: Revision,
}

/// Switches that can also follow a style or be its opposite.
const SWITCHES: &[(u16, &str)] = &[
    (0x0835, "w:b"),
    (0x0836, "w:i"),
    (0x0837, "w:strike"),
    (0x0838, "w:outline"),
    (0x0839, "w:shadow"),
    (0x083A, "w:smallCaps"),
    (0x083B, "w:caps"),
    (0x083C, "w:vanish"),
    (0x0854, "w:imprint"),
    (0x0858, "w:emboss"),
    (0x085C, "w:bCs"),
    (0x085D, "w:iCs"),
    (0x2A53, "w:dstrike"),
];

impl Character {
    pub fn new() -> Character {
        Character {
            props: Props::new(RUN),
            special: false,
            place: None,
            is_data: false,
            is_object: false,
            symbol: None,
            is_inserted: false,
            insertion: Revision::default(),
            is_deleted: false,
            deletion: Revision::default(),
        }
    }

    /// Applies a list of changes. `style_is_on` tells what the style says about a switch.
    pub fn apply(&mut self, changes: &[u8], names: &dyn Names, style_is_on: &dyn Fn(&str) -> bool) {
        for sprm in sprms(changes) {
            if let Some((_, name)) = SWITCHES.iter().find(|(code, _)| *code == sprm.code) {
                match sprm.byte() {
                    // As the style says.
                    0x80 => self.props.remove(name),
                    0x81 => self.props.flag(name, !style_is_on(name)),
                    value => self.props.flag(name, value != 0),
                }
                continue;
            }
            self.apply_one(&sprm, names);
        }
    }

    fn apply_one(&mut self, sprm: &Sprm, names: &dyn Names) {
        let p = &mut self.props;
        match sprm.code {
            0x0800 => self.is_deleted = sprm.is_on(),
            0x0801 => self.is_inserted = sprm.is_on(),
            0x4804 => self.insertion.author = names.author(sprm.word()),
            0x4863 => self.deletion.author = names.author(sprm.word()),
            0x6805 => self.insertion.date = date(sprm.long()),
            0x6864 => self.deletion.date = date(sprm.long()),
            0x6A03 => {
                self.place = Some(sprm.long());
                self.special = true;
            }
            0x0806 => self.is_data = sprm.is_on(),
            0x080A | 0x0856 => self.is_object = sprm.is_on(),
            0x0855 => self.special = sprm.is_on(),
            0x6A09 => {
                self.symbol = sprm.value.u16(0).zip(sprm.value.u16(2));
                self.special = true;
            }
            0x4A30 => {
                if let Some(id) = names.style_id(sprm.word()) {
                    p.val("w:rStyle", id);
                }
            }
            // Back to what the style says.
            0x2A33 => *p = Props::new(RUN),
            0x2A0C => p.val("w:highlight", highlight(sprm.byte())),
            0x2A3E => p.val("w:u", underline(sprm.byte())),
            0x6877 => {
                if let Some(color) = rgb(sprm.value) {
                    p.attr("w:u", "w:color", color);
                }
            }
            0x8840 => p.val("w:spacing", sprm.int()),
            0x2A42 => p.val("w:color", color(sprm.byte())),
            0x6870 => {
                if let Some(color) = rgb(sprm.value) {
                    p.val("w:color", color);
                }
            }
            0x4A43 if sprm.word() > 0 => p.val("w:sz", sprm.word()),
            0x4A61 if sprm.word() > 0 => p.val("w:szCs", sprm.word()),
            0x4845 => p.val("w:position", sprm.int()),
            0x484B => p.val("w:kern", sprm.word()),
            0x4852 => p.val("w:w", sprm.word()),
            0x2A48 => p.val(
                "w:vertAlign",
                match sprm.byte() {
                    1 => "superscript",
                    2 => "subscript",
                    _ => "baseline",
                },
            ),
            0x4A4F | 0x4A50 | 0x4A51 | 0x4A5E => {
                let attr = match sprm.code {
                    0x4A4F => "w:ascii",
                    0x4A50 => "w:eastAsia",
                    0x4A51 => "w:hAnsi",
                    _ => "w:cs",
                };
                if let Some(font) = names.font(sprm.word()) {
                    p.attr("w:rFonts", attr, font);
                }
            }
            0x6865 | 0xCA72 => {
                let line = match sprm.code {
                    0x6865 => Line::short(sprm.value),
                    _ => Line::long(sprm.value),
                };
                match line {
                    Some(line) => p.attrs("w:bdr", line.attrs()),
                    None => p.remove("w:bdr"),
                }
            }
            0x4866 | 0xCA71 => {
                let shade = match sprm.code {
                    0x4866 => Shade::short(sprm.word()),
                    _ => Shade::long(sprm.value),
                };
                match shade {
                    Some(shade) => p.attrs("w:shd", shade.attrs()),
                    None => p.remove("w:shd"),
                }
            }
            0x0811 => p.flag("w:webHidden", sprm.is_on()),
            0x0875 => p.flag("w:noProof", sprm.is_on()),
            0x085A => p.flag("w:rtl", sprm.is_on()),
            0x0882 => p.flag("w:cs", sprm.is_on()),
            _ => {}
        }
    }
}

fn underline(kind: u8) -> &'static str {
    match kind {
        0 => "none",
        2 => "words",
        3 => "double",
        4 => "dotted",
        6 => "thick",
        7 => "dash",
        9 => "dotDash",
        0x0A => "dotDotDash",
        0x0B => "wave",
        0x14 => "dottedHeavy",
        0x17 => "dashedHeavy",
        0x19 => "dashDotHeavy",
        0x1A => "dashDotDotHeavy",
        0x1B => "wavyHeavy",
        0x27 => "dashLong",
        0x2B => "wavyDouble",
        0x37 => "dashLongHeavy",
        _ => "single",
    }
}

/// Minutes, hours, day, month and year in 32 bits.
fn date(value: u32) -> Option<String> {
    let part = |shift: u32, bits: u32| value >> shift & ((1 << bits) - 1);
    let (minute, hour, day) = (part(0, 6), part(6, 5), part(11, 5));
    let (month, year) = (part(16, 4), part(20, 9) + 1900);
    let valid = minute < 60 && hour < 24 && (1..=31).contains(&day) && (1..=12).contains(&month);
    valid.then(|| format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:00Z"))
}

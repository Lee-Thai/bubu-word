//! Colors, lines and shadings, which text, paragraphs and tables share.

use crate::bytes::Bytes;

const COLORS: [&str; 17] = [
    "auto", "000000", "0000FF", "00FFFF", "00FF00", "FF00FF", "FF0000", "FFFF00", "FFFFFF",
    "000080", "008080", "008000", "800080", "800000", "808000", "808080", "C0C0C0",
];

const HIGHLIGHTS: [&str; 17] = [
    "none",
    "black",
    "blue",
    "cyan",
    "green",
    "magenta",
    "red",
    "yellow",
    "white",
    "darkBlue",
    "darkCyan",
    "darkGreen",
    "darkMagenta",
    "darkRed",
    "darkYellow",
    "darkGray",
    "lightGray",
];

/// One of the 16 colors of old versions.
pub fn color(index: u8) -> String {
    COLORS
        .get(usize::from(index))
        .unwrap_or(&"auto")
        .to_string()
}

pub fn highlight(index: u8) -> &'static str {
    HIGHLIGHTS.get(usize::from(index)).unwrap_or(&"none")
}

/// A color as red, green, blue and a mark for the automatic one.
pub fn rgb(data: &[u8]) -> Option<String> {
    let bytes = data.part(0, 4)?;
    Some(match bytes[3] {
        0 => format!("{:02X}{:02X}{:02X}", bytes[0], bytes[1], bytes[2]),
        _ => "auto".into(),
    })
}

fn line_style(kind: u8) -> &'static str {
    match kind {
        0 => "none",
        1 | 5 => "single",
        2 => "thick",
        3 => "double",
        6 => "dotted",
        7 => "dashed",
        8 => "dotDash",
        9 => "dotDotDash",
        0x0A => "triple",
        0x0B => "thinThickSmallGap",
        0x0C => "thickThinSmallGap",
        0x0D => "thinThickThinSmallGap",
        0x0E => "thinThickMediumGap",
        0x0F => "thickThinMediumGap",
        0x10 => "thinThickThinMediumGap",
        0x11 => "thinThickLargeGap",
        0x12 => "thickThinLargeGap",
        0x13 => "thinThickThinLargeGap",
        0x14 => "wave",
        0x15 => "doubleWave",
        0x16 => "dashSmallGap",
        0x17 => "dashDotStroked",
        0x18 => "threeDEmboss",
        0x19 => "threeDEngrave",
        0x1A => "outset",
        0x1B => "inset",
        _ => "single",
    }
}

/// A line of a border.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Line {
    style: &'static str,
    size: u8,
    space: u8,
    pub color: String,
}

impl Line {
    pub fn none() -> Line {
        Line {
            style: "nil",
            size: 0,
            space: 0,
            color: "auto".into(),
        }
    }

    /// The four bytes of old versions. Nothing if all are zero, which leaves it open.
    pub fn short(data: &[u8]) -> Option<Line> {
        match data.u32(0)? {
            0 => return None,
            u32::MAX => return Some(Line::none()),
            _ => {}
        }
        Some(Line {
            style: line_style(data.u8(1)?),
            size: data.u8(0)?,
            space: data.u8(3)? & 0x1F,
            color: color(data.u8(2)?),
        })
    }

    /// Eight bytes, with any color.
    pub fn long(data: &[u8]) -> Option<Line> {
        let data = data.part(0, 8)?;
        if data.u32(4)? == u32::MAX {
            return Some(Line::none());
        }
        Some(Line {
            style: line_style(data.u8(5)?),
            size: data.u8(4)?,
            space: data.u8(6)? & 0x1F,
            color: rgb(data)?,
        })
    }

    pub fn is_none(&self) -> bool {
        matches!(self.style, "nil" | "none")
    }

    pub fn attrs(&self) -> Vec<(&'static str, String)> {
        if self.is_none() {
            return vec![("w:val", self.style.into())];
        }
        vec![
            ("w:val", self.style.into()),
            ("w:sz", self.size.to_string()),
            ("w:space", self.space.to_string()),
            ("w:color", self.color.clone()),
        ]
    }

    pub fn to_xml(&self, name: &str) -> String {
        let attrs = self.attrs();
        let attrs: String = attrs.iter().map(|(k, v)| format!(" {k}=\"{v}\"")).collect();
        format!("<{name}{attrs}/>")
    }
}

/// A background, as pattern, color of the pattern and color behind it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Shade {
    pattern: String,
    front: String,
    back: String,
}

impl Shade {
    fn new(front: String, back: String, pattern: u16) -> Option<Shade> {
        let percent = match pattern {
            // A solid area shows the color of the pattern alone.
            1 => {
                return Some(Shade {
                    pattern: "clear".into(),
                    back: if front == "auto" {
                        "000000".into()
                    } else {
                        front
                    },
                    front: "auto".into(),
                })
            }
            2 => 5,
            3 => 10,
            4 => 20,
            5 => 25,
            6 => 30,
            7 => 40,
            8 => 50,
            9 => 60,
            10 => 70,
            11 => 75,
            12 => 80,
            13 => 90,
            37 => 12,
            38 => 15,
            43 => 35,
            44 => 37,
            46 => 45,
            49 => 55,
            51 => 62,
            52 => 65,
            57 => 85,
            58 => 87,
            60 => 95,
            u16::MAX => return None,
            _ => 0,
        };
        Some(Shade {
            pattern: match percent {
                0 => "clear".into(),
                percent => format!("pct{percent}"),
            },
            front,
            back,
        })
    }

    pub fn short(value: u16) -> Option<Shade> {
        if value == u16::MAX {
            return None;
        }
        let (front, back) = ((value & 0x1F) as u8, (value >> 5 & 0x1F) as u8);
        Shade::new(color(front), color(back), value >> 10)
    }

    pub fn long(data: &[u8]) -> Option<Shade> {
        Shade::new(rgb(data)?, rgb(data.get(4..)?)?, data.u16(8)?)
    }

    /// Without any effect.
    pub fn is_clear(&self) -> bool {
        self.pattern == "clear" && self.back == "auto"
    }

    pub fn attrs(&self) -> Vec<(&'static str, String)> {
        vec![
            ("w:val", self.pattern.clone()),
            ("w:color", self.front.clone()),
            ("w:fill", self.back.clone()),
        ]
    }
}

//! Pictures in RTF. Word copies text as HTML with links to its pictures, which cannot be
//! followed, and puts the pictures themselves only into the RTF next to it.

use serde::Serialize;

/// Size of the visible part in EMU, `None` when the file does not say.
#[derive(Debug, PartialEq, Serialize)]
pub struct Size {
    pub width: i64,
    pub height: i64,
}

/// What is cut off at each side, in 1/1000 percent.
#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Crop {
    pub left: i64,
    pub top: i64,
    pub right: i64,
    pub bottom: i64,
}

/// How the picture is turned after cropping: mirrored first, then rotated.
#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Turn {
    /// Clockwise.
    pub degrees: f64,
    pub mirror_x: bool,
    pub mirror_y: bool,
}

#[derive(Debug, PartialEq)]
pub struct Picture {
    /// Word swaps the sides of a picture that lies on its side.
    pub size: Option<Size>,
    pub crop: Crop,
    pub turn: Turn,
    /// Content of the picture file. Empty for formats other than PNG and JPEG.
    pub data: Vec<u8>,
}

const EMU_PER_TWIP: i64 = 635;

/// Copies of a picture for old programs, and pictures that are not part of the text.
const SKIPPED: &[&str] = &[
    "nonshppict",
    "shprslt",
    "listpicture",
    "header",
    "headerl",
    "headerr",
    "headerf",
    "footer",
    "footerl",
    "footerr",
    "footerf",
];

#[derive(Default)]
struct Pict {
    known: bool,
    goal: (i64, i64),
    scale: (Option<i64>, Option<i64>),
    crop: Crop,
    data: Vec<u8>,
    half: Option<u8>,
    turn: Turn,
    /// Name of the property whose value comes next.
    name: String,
    /// Name or value being read.
    text: Option<String>,
}

impl Pict {
    fn word(&mut self, word: &str, number: Option<i64>) {
        let n = number.unwrap_or(0);
        match word {
            "pngblip" | "jpegblip" => self.known = true,
            "picwgoal" => self.goal.0 = n,
            "pichgoal" => self.goal.1 = n,
            "picscalex" => self.scale.0 = number,
            "picscaley" => self.scale.1 = number,
            "piccropl" => self.crop.left = n,
            "piccropt" => self.crop.top = n,
            "piccropr" => self.crop.right = n,
            "piccropb" => self.crop.bottom = n,
            _ => {}
        }
    }

    /// Takes a property such as `{\sp{\sn rotation}{\sv 5898240}}`.
    fn property(&mut self, value: &str) {
        let on = value != "0";
        match self.name.as_str() {
            "rotation" => {
                self.turn.degrees = value.parse::<i32>().map_or(0.0, |n| f64::from(n) / 65536.0)
            }
            "fFlipH" => self.turn.mirror_x = on,
            "fFlipV" => self.turn.mirror_y = on,
            _ => {}
        }
    }

    fn close_group(&mut self) {
        if let Some(text) = self.text.take() {
            if self.name.is_empty() {
                self.name = text;
            } else {
                self.property(&text);
                self.name.clear();
            }
        }
    }

    fn hex(&mut self, byte: u8) {
        let Some(digit) = (byte as char).to_digit(16) else {
            return;
        };
        match self.half.take() {
            Some(high) => self.data.push(high << 4 | digit as u8),
            None => self.half = Some(digit as u8),
        }
    }

    fn finish(self) -> Picture {
        // The crop is in twips of the whole picture before scaling.
        let visible = |goal: i64, cut: i64, scale: Option<i64>| {
            (goal.clamp(0, 1 << 24) - cut.clamp(-(1 << 24), 1 << 24))
                * scale.unwrap_or(100).clamp(0, 10_000)
                * EMU_PER_TWIP
                / 100
        };
        let width = visible(self.goal.0, self.crop.left + self.crop.right, self.scale.0);
        let height = visible(self.goal.1, self.crop.top + self.crop.bottom, self.scale.1);
        let sized = width > 0 && height > 0;
        let part = |cut: i64, goal: i64| if sized { cut * 100_000 / goal } else { 0 };
        Picture {
            size: sized.then_some(Size { width, height }),
            crop: Crop {
                left: part(self.crop.left, self.goal.0),
                top: part(self.crop.top, self.goal.1),
                right: part(self.crop.right, self.goal.0),
                bottom: part(self.crop.bottom, self.goal.1),
            },
            turn: self.turn,
            data: if self.known { self.data } else { vec![] },
        }
    }
}

/// All pictures of the text, in order.
pub fn pictures(rtf: &[u8]) -> Vec<Picture> {
    let mut found = vec![];
    // One entry for each open group: whether it is skipped.
    let mut groups: Vec<bool> = vec![];
    // The picture being read, and how many groups were open at its start.
    let mut pict: Option<(usize, Pict)> = None;
    let mut rest = rtf;

    while let Some((&byte, after)) = rest.split_first() {
        rest = after;
        match byte {
            b'{' => groups.push(groups.last().copied().unwrap_or(false)),
            b'}' => {
                if pict
                    .as_ref()
                    .is_some_and(|(depth, _)| *depth == groups.len())
                {
                    found.extend(pict.take().map(|(_, p)| p.finish()));
                }
                if let Some((_, p)) = &mut pict {
                    p.close_group();
                }
                groups.pop();
            }
            b'\\' => {
                let letters = rest.iter().take_while(|b| b.is_ascii_alphabetic()).count();
                if letters == 0 {
                    // A symbol. `\'` is followed by two hexadecimal digits.
                    let length = if rest.first() == Some(&b'\'') { 3 } else { 1 };
                    rest = rest.get(length..).unwrap_or_default();
                    continue;
                }
                let word = std::str::from_utf8(&rest[..letters]).unwrap_or_default();
                rest = &rest[letters..];
                let sign = usize::from(rest.first() == Some(&b'-'));
                let digits = rest[sign..]
                    .iter()
                    .take_while(|b| b.is_ascii_digit())
                    .count();
                let mut number = None;
                if digits > 0 {
                    let text = std::str::from_utf8(&rest[..sign + digits]).unwrap_or_default();
                    number = text.parse::<i32>().ok().map(i64::from);
                    rest = &rest[sign + digits..];
                }
                rest = rest.strip_prefix(b" ").unwrap_or(rest);

                if word == "bin" {
                    let length = number.unwrap_or(0).clamp(0, rest.len() as i64) as usize;
                    let (data, after) = rest.split_at(length);
                    rest = after;
                    if let Some((depth, p)) = &mut pict {
                        if *depth == groups.len() {
                            p.data.extend_from_slice(data);
                        }
                    }
                    continue;
                }
                if SKIPPED.contains(&word) {
                    if let Some(skip) = groups.last_mut() {
                        *skip = true;
                    }
                }
                let skipped = groups.last().copied().unwrap_or(false);
                match &mut pict {
                    Some((depth, p)) if *depth == groups.len() => p.word(word, number),
                    Some((_, p)) if word == "sn" || word == "sv" => {
                        if word == "sn" {
                            p.name.clear();
                        }
                        p.text = Some(String::new());
                    }
                    None if word == "pict" && !skipped => {
                        pict = Some((groups.len(), Pict::default()));
                    }
                    _ => {}
                }
            }
            _ => {
                if let Some((depth, p)) = &mut pict {
                    if *depth == groups.len() {
                        p.hex(byte);
                    } else if let Some(text) = &mut p.text {
                        text.push(byte as char);
                    }
                }
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_pictures_as_word_writes_them() {
        // Shaped like the clipboard of Word for Mac.
        let rtf = br"{\rtf1\ansi a\'e1 {\*\shppict{\pict{\*\picprop\shplid1{\sp{\sn x}{\sv ff}}{\sp{\sn fFlipH}{\sv 1}}
{\sp{\sn rotation}{\sv 5898240}}}
\picscalex50\picscaley25\piccropl1600\piccropr0\picw11289\pich5644\picwgoal6400\pichgoal3200
\pngblip\bliptag255{\*\blipuid 00ff00ff}89504e
47}}{\nonshppict{\pict\picwgoal10\pichgoal10\wmetafile8 0102}}
{\header{\pict\pngblip 01}}{\pict\jpegblip\bin3 }{\}}b\par}";
        let found = pictures(rtf);
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].data, b"\x89PNG");
        assert_eq!(
            found[0].size,
            Some(Size {
                width: 2400 * 635,
                height: 800 * 635
            })
        );
        assert_eq!(
            found[0].turn,
            Turn {
                degrees: 90.0,
                mirror_x: true,
                mirror_y: false
            }
        );
        assert_eq!(found[1].turn, Turn::default());
        assert_eq!(found[0].crop.left, 25_000);
        assert_eq!(found[0].crop.right, 0);
        // Raw bytes may look like the end of a group. No size is given here.
        assert_eq!(found[1].data, b"}{\\");
        assert_eq!(found[1].size, None);
    }

    #[test]
    fn counts_pictures_it_cannot_use() {
        let found = pictures(br"{\rtf1{\pict\emfblip\picwgoal10\pichgoal10 0102}}");
        assert_eq!(found.len(), 1);
        assert!(found[0].data.is_empty());
    }

    #[test]
    fn survives_broken_input() {
        for rtf in [
            &br"}}}{\pict"[..],
            br"\",
            br"\'f",
            br"{\pict\pngblip\bin99999999999 ab}",
            br"{\pict\pngblip\bin-5 ab}",
            br"{\pict\pngblip\picwgoal2147483647\picscalex2147483647\piccropl-2147483648\pichgoal1 abc}",
            br"{\pict\picwgoal5\piccropl5\pichgoal0 ab}",
        ] {
            pictures(rtf);
        }
    }
}

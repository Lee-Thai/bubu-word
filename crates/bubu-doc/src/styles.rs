//! The styles of the document.

use crate::bytes::Bytes;
use crate::character::{Character, Names};
use crate::file::{File, Table};
use crate::names::FileNames;
use crate::package::W_NS;
use crate::paragraph::Paragraph;
use crate::props::escape;

const NO_STYLE: u16 = 0xFFF;
const PARAGRAPH: u16 = 1;
const CHARACTER: u16 = 2;

struct Style {
    kind: u16,
    name: String,
    aliases: String,
    base: u16,
    next: u16,
    paragraph: Vec<u8>,
    character: Vec<u8>,
}

pub struct Styles {
    styles: Vec<Option<Style>>,
    /// Fonts of text without any formatting, for Latin, East Asian and other letters.
    fonts: [u16; 3],
}

/// Built-in styles by number. Their names in the file depend on the language of Word.
fn builtin(number: u16) -> Option<(String, String)> {
    let name = match number {
        0 => "Normal".into(),
        1..=9 => format!("heading {number}"),
        19..=27 => format!("toc {}", number - 18),
        29 => "footnote text".into(),
        30 => "annotation text".into(),
        31 => "header".into(),
        32 => "footer".into(),
        34 => "caption".into(),
        38 => "footnote reference".into(),
        39 => "annotation reference".into(),
        41 => "page number".into(),
        42 => "endnote reference".into(),
        43 => "endnote text".into(),
        62 => "Title".into(),
        65 => "Default Paragraph Font".into(),
        66 => "Body Text".into(),
        67 => "Body Text Indent".into(),
        74 => "Subtitle".into(),
        85 => "Hyperlink".into(),
        87 => "Strong".into(),
        88 => "Emphasis".into(),
        _ => return None,
    };
    let mut id = String::new();
    for word in name.split(' ') {
        let mut letters = word.chars();
        id.extend(letters.next().map(|c| c.to_ascii_uppercase()));
        id.push_str(letters.as_str());
    }
    Some((name, id))
}

impl Styles {
    /// Also gives every style its id in `names`.
    pub fn read(file: &File, names: &mut FileNames) -> Styles {
        let data = file.table(Table::Styles);
        let header = usize::from(data.u16(0).unwrap_or(0));
        let count = data.u16(2).unwrap_or(0);
        let fixed = usize::from(data.u16(4).unwrap_or(0));
        let font = |i: usize| data.u16(14 + i * 2).unwrap_or(0);
        let mut styles = Vec::new();
        let mut at = 2 + header;
        for index in 0..count {
            let Some(length) = data.u16(at).map(usize::from) else {
                break;
            };
            let entry = data.part(at + 2, length).unwrap_or_default();
            at += 2 + length;
            let found = read_style(entry, fixed);
            let id = found.as_ref().map(|(_, number)| {
                let id = builtin(*number).map(|(_, id)| id);
                let taken = |id: &String| names.styles.iter().flatten().any(|other| other == id);
                id.filter(|id| !taken(id))
                    .unwrap_or_else(|| format!("Style{index}"))
            });
            names.styles.push(id);
            styles.push(found.map(|(style, _)| style));
        }
        Styles {
            styles,
            fonts: [font(0), font(1), font(2)],
        }
    }

    fn get(&self, index: u16) -> Option<&Style> {
        self.styles.get(usize::from(index))?.as_ref()
    }

    /// Whether a style, or one it is based on, sets a switch.
    pub fn is_on(&self, index: u16, switch: &str, names: &dyn Names) -> bool {
        self.switch(index, switch, names, 0)
    }

    fn switch(&self, index: u16, switch: &str, names: &dyn Names, depth: u32) -> bool {
        let Some(style) = self.get(index).filter(|_| depth < 32) else {
            return false;
        };
        let below = |name: &str| self.switch(style.base, name, names, depth + 1);
        let mut character = Character::new();
        character.apply(&style.character, names, &below);
        let own = character.props.is_on(switch);
        own.unwrap_or_else(|| below(switch))
    }

    /// Whether the text of a paragraph style belongs to a list or a table by itself.
    pub fn paragraph(&self, index: u16) -> Paragraph {
        let mut paragraph = Paragraph::new();
        if let Some(style) = self.get(index) {
            paragraph.apply(&style.paragraph);
        }
        paragraph
    }

    pub fn to_xml(&self, names: &FileNames) -> String {
        let font = |i: usize| names.font(self.fonts[i]).unwrap_or("Times New Roman");
        let (latin, asian, other) = (escape(font(0)), escape(font(1)), escape(font(2)));
        let mut xml = format!(
            r#"<w:styles xmlns:w="{W_NS}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="{latin}" w:eastAsia="{asian}" w:hAnsi="{other}" w:cs="Times New Roman"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>"#
        );
        for (index, style) in self.styles.iter().enumerate() {
            let (Some(style), Some(id)) = (style, names.style_id(index as u16)) else {
                continue;
            };
            xml.push_str(&self.style_xml(style, index as u16, id, names));
        }
        xml.push_str("</w:styles>");
        xml
    }

    fn style_xml(&self, style: &Style, index: u16, id: &str, names: &FileNames) -> String {
        let kind = match style.kind {
            PARAGRAPH => "paragraph",
            _ => "character",
        };
        let is_default = id == "Normal" || id == "DefaultParagraphFont";
        let default = if is_default { r#" w:default="1""# } else { "" };
        let same_kind = |index: u16| self.get(index).is_some_and(|s| s.kind == style.kind);
        let reference = |name: &str, other: u16| match names.style_id(other) {
            Some(id) if other != index && same_kind(other) => {
                format!(r#"<w:{name} w:val="{id}"/>"#)
            }
            _ => String::new(),
        };
        let aliases = match style.aliases.is_empty() {
            true => String::new(),
            false => format!(r#"<w:aliases w:val="{}"/>"#, escape(&style.aliases)),
        };
        let base = reference("basedOn", style.base);
        let next = match style.kind {
            PARAGRAPH => reference("next", style.next),
            _ => String::new(),
        };
        let paragraph = match style.kind {
            PARAGRAPH => {
                let props = self.paragraph(index).props.to_xml();
                format!("<w:pPr>{props}</w:pPr>")
            }
            _ => String::new(),
        };
        let mut character = Character::new();
        character.apply(&style.character, names, &|name| {
            self.is_on(style.base, name, names)
        });
        // A style cannot use another one as formatting.
        character.props.remove("w:rStyle");
        let run = character.props.to_xml();
        format!(
            r#"<w:style w:type="{kind}"{default} w:styleId="{id}"><w:name w:val="{name}"/>{aliases}{base}{next}<w:qFormat/>{paragraph}<w:rPr>{run}</w:rPr></w:style>"#,
            name = escape(&style.name)
        )
    }
}

/// Returns nothing for empty places and for styles of tables and lists. The formatting
/// those give is also stored with the tables and paragraphs.
fn read_style(entry: &[u8], fixed: usize) -> Option<(Style, u16)> {
    let number = entry.u16(0)? & 0xFFF;
    let second = entry.u16(2)?;
    let (kind, base) = (second & 0xF, second >> 4);
    let third = entry.u16(4)?;
    let (parts, next) = (third & 0xF, third >> 4);
    if kind != PARAGRAPH && kind != CHARACTER {
        return None;
    }
    let length = usize::from(entry.u16(fixed)?);
    let stored = entry.utf16(fixed + 2, length)?;
    let (name, aliases) = stored.split_once(',').unwrap_or((&stored, ""));
    let mut at = fixed + 2 + length * 2 + 2;
    let mut found: Vec<&[u8]> = Vec::new();
    for _ in 0..parts {
        at += at % 2;
        let length = entry.u16(at).map_or(0, usize::from);
        found.push(entry.part(at + 2, length).unwrap_or_default());
        at += 2 + length;
    }
    let part = |i: usize| found.get(i).copied().unwrap_or_default();
    let (paragraph, character) = match kind {
        // The number of the style comes first.
        PARAGRAPH => (part(0).get(2..).unwrap_or_default(), part(1)),
        _ => (&[][..], part(0)),
    };
    let name = builtin(number).map_or(name.to_string(), |(name, _)| name);
    let style = Style {
        kind,
        name,
        aliases: aliases.to_string(),
        base: if base == NO_STYLE { u16::MAX } else { base },
        next,
        paragraph: paragraph.to_vec(),
        character: character.to_vec(),
    };
    Some((style, number))
}

//! Fields, such as links and page numbers. The file marks their start, the end of their
//! code and the end of their result with characters in the text.

use crate::props::escape;

/// A stretch of a paragraph.
pub enum Item {
    /// Finished markup.
    Xml(String),
    /// Part of the code of a field, with the properties of its run.
    Code {
        props: String,
        text: String,
    },
    /// Settings of a form field, by their place in the data stream.
    Settings(u32),
    Begin(String),
    Separate(String),
    End(String),
}

/// What a paragraph refers to and cannot decide itself.
pub trait Context {
    /// Id of the relationship to an address.
    fn address(&mut self, url: &str) -> String;
    /// Whether a box in a form is ticked.
    fn is_ticked(&self, settings: u32) -> bool;
}

/// Fields that only say where their result came from.
fn is_wrapper(name: &str) -> bool {
    matches!(
        name,
        "EMBED" | "LINK" | "SHAPE" | "CONTROL" | "FORMTEXT" | "FORMDROPDOWN" | "INCLUDEPICTURE"
    )
}

pub fn to_xml(items: &[Item], context: &mut dyn Context) -> String {
    let mut xml = String::new();
    let mut index = 0;
    while let Some(item) = items.get(index) {
        index += 1;
        match item {
            Item::Xml(content) => xml.push_str(content),
            Item::Code { props, text } => xml.push_str(&format!(
                r#"<w:r>{props}<w:instrText xml:space="preserve">{}</w:instrText></w:r>"#,
                escape(text)
            )),
            Item::Settings(_) => {}
            Item::Begin(props) => match whole(&items[index - 1..], context) {
                Some((content, length)) => {
                    xml.push_str(&content);
                    index += length - 1;
                }
                None => xml.push_str(&mark(props, "begin")),
            },
            Item::Separate(props) => xml.push_str(&mark(props, "separate")),
            Item::End(props) => xml.push_str(&mark(props, "end")),
        }
    }
    xml
}

fn mark(props: &str, kind: &str) -> String {
    format!(r#"<w:r>{props}<w:fldChar w:fldCharType="{kind}"/></w:r>"#)
}

/// A field that ends in the same paragraph and has a form of its own in a .docx file.
/// Also returns how many items belong to it.
fn whole(items: &[Item], context: &mut dyn Context) -> Option<(String, usize)> {
    let mut depth = 0;
    let mut separator = None;
    let mut end = None;
    for (index, item) in items.iter().enumerate() {
        match item {
            Item::Begin(_) => depth += 1,
            Item::Separate(_) if depth == 1 => separator = Some(index),
            Item::End(_) => {
                depth -= 1;
                if depth == 0 {
                    end = Some(index);
                    break;
                }
            }
            _ => {}
        }
    }
    let end = end?;
    let code_end = separator.unwrap_or(end);
    let code: String = items[1..code_end]
        .iter()
        .filter_map(|item| match item {
            Item::Code { text, .. } => Some(text.as_str()),
            _ => None,
        })
        .collect();
    let result = separator.map_or(&[][..], |at| &items[at + 1..end]);
    let name = code.split_whitespace().next().unwrap_or("").to_uppercase();
    let content = match name.as_str() {
        "HYPERLINK" => {
            let attrs = link(&code, context)?;
            let result = to_xml(result, context);
            // A link cannot be inside another one.
            (!result.is_empty() && !result.contains("<w:hyperlink")).then_some(())?;
            format!("<w:hyperlink{attrs}>{result}</w:hyperlink>")
        }
        "FORMCHECKBOX" => {
            let settings = items[..end].iter().find_map(|item| match item {
                Item::Settings(place) => Some(*place),
                _ => None,
            });
            let ticked = settings.is_some_and(|place| context.is_ticked(place));
            format!("<w:r><w:t>{}</w:t></w:r>", if ticked { '☒' } else { '☐' })
        }
        name if is_wrapper(name) => to_xml(result, context),
        _ => return None,
    };
    Some((content, end + 1))
}

/// Attributes of a link with the code `HYPERLINK "address" \l "place" \o "tip"`.
fn link(code: &str, context: &mut dyn Context) -> Option<String> {
    let mut words = words(code).into_iter().skip(1);
    let (mut url, mut place, mut tip) = (None, None, None);
    while let Some(word) = words.next() {
        match word.as_str() {
            "\\l" => place = words.next(),
            "\\o" => tip = words.next(),
            "\\t" => drop(words.next()),
            word if word.starts_with('\\') => {}
            _ => url = Some(word),
        }
    }
    let mut attrs = String::new();
    if let Some(url) = url.filter(|u| !u.is_empty()) {
        attrs.push_str(&format!(r#" r:id="{}""#, context.address(&url)));
    }
    if let Some(place) = place {
        attrs.push_str(&format!(r#" w:anchor="{}""#, escape(&place)));
    }
    if attrs.is_empty() {
        return None;
    }
    if let Some(tip) = tip {
        attrs.push_str(&format!(r#" w:tooltip="{}""#, escape(&tip)));
    }
    Some(attrs)
}

/// Splits at spaces outside of quotes. A backslash protects a quote or another one.
fn words(code: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word: Option<String> = None;
    let mut quoted = false;
    let mut chars = code.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' | '“' | '”' => {
                quoted = !quoted;
                word.get_or_insert_default();
            }
            '\\' if quoted && matches!(chars.peek(), Some('\\' | '"')) => {
                word.get_or_insert_default().extend(chars.next());
            }
            c if c.is_whitespace() && !quoted => words.extend(word.take()),
            c => word.get_or_insert_default().push(c),
        }
    }
    words.extend(word);
    words
}

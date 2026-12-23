//! Writes runs of text.

use crate::character::{Character, Revision};
use crate::props::escape;

/// `is_mark` is for the mark at the end of a paragraph, which shows its own changes.
pub fn run_props(character: &Character, is_mark: bool) -> String {
    let mut props = character.props.clone();
    if is_mark {
        if character.is_inserted {
            props.attrs("w:ins", revision(&character.insertion));
        }
        if character.is_deleted {
            props.attrs("w:del", revision(&character.deletion));
        }
    }
    match props.is_empty() {
        true => String::new(),
        false => format!("<w:rPr>{}</w:rPr>", props.to_xml()),
    }
}

fn revision(revision: &Revision) -> Vec<(&'static str, String)> {
    let mut attrs = vec![
        ("w:id", "0".to_string()),
        ("w:author", revision.author.clone()),
    ];
    attrs.extend(revision.date.clone().map(|date| ("w:date", date)));
    attrs
}

/// Marks text that was added or deleted while changes were tracked.
pub fn wrap(run: &str, character: &Character) -> String {
    let mut xml = run.to_string();
    for (is_on, name, about) in [
        (character.is_deleted, "w:del", &character.deletion),
        (character.is_inserted, "w:ins", &character.insertion),
    ] {
        if is_on {
            let attrs: String = revision(about)
                .iter()
                .map(|(k, v)| format!(" {k}=\"{}\"", escape(v)))
                .collect();
            xml = format!("<{name}{attrs}>{xml}</{name}>");
        }
    }
    xml
}

pub fn text_xml(text: &str, is_deleted: bool) -> String {
    let tag = if is_deleted { "w:delText" } else { "w:t" };
    let mut xml = String::new();
    let mut plain = String::new();
    let flush = |plain: &mut String, xml: &mut String| {
        if !plain.is_empty() {
            let content = escape(plain);
            xml.push_str(&format!(r#"<{tag} xml:space="preserve">{content}</{tag}>"#));
            plain.clear();
        }
    };
    for c in text.chars() {
        let other = match c {
            '\t' => "<w:tab/>",
            '\u{b}' => "<w:br/>",
            '\u{c}' => r#"<w:br w:type="page"/>"#,
            '\u{e}' => r#"<w:br w:type="column"/>"#,
            '\u{1e}' => "<w:noBreakHyphen/>",
            '\u{1f}' => "<w:softHyphen/>",
            c => {
                plain.push(c);
                continue;
            }
        };
        flush(&mut plain, &mut xml);
        xml.push_str(other);
    }
    flush(&mut plain, &mut xml);
    xml
}

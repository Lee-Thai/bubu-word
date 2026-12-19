//! A small XML tree that can be written back without losing unknown content.

use quick_xml::escape::{escape, partial_escape};
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;

use crate::DocxError;

/// Guards the recursive code below against stack overflow on hostile files.
const MAX_DEPTH: usize = 256;

#[derive(Debug, Clone, PartialEq)]
pub enum Node {
    Element(Element),
    Text(String),
    /// Already serialized XML. Only created when writing.
    Raw(String),
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Element {
    /// Qualified name, such as `w:p`.
    pub name: String,
    pub attrs: Vec<(String, String)>,
    pub children: Vec<Node>,
}

impl Element {
    pub fn elements(&self) -> impl Iterator<Item = &Element> {
        self.children.iter().filter_map(|n| match n {
            Node::Element(e) => Some(e),
            _ => None,
        })
    }

    pub fn child(&self, name: &str) -> Option<&Element> {
        self.elements().find(|e| e.name == name)
    }

    pub fn child_mut(&mut self, name: &str) -> Option<&mut Element> {
        self.children.iter_mut().find_map(|n| match n {
            Node::Element(e) if e.name == name => Some(e),
            _ => None,
        })
    }

    pub fn set_attr(&mut self, name: &str, value: String) {
        match self.attrs.iter_mut().find(|(k, _)| k == name) {
            Some((_, v)) => *v = value,
            None => self.attrs.push((name.to_string(), value)),
        }
    }

    pub fn attr(&self, name: &str) -> Option<&str> {
        self.attrs
            .iter()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.as_str())
    }

    /// The `w:val` attribute.
    pub fn val(&self) -> Option<&str> {
        self.attr("w:val")
    }

    /// `w:val` of a child element.
    pub fn child_val(&self, name: &str) -> Option<&str> {
        self.child(name).and_then(Element::val)
    }

    pub fn to_xml(&self) -> String {
        let mut out = String::new();
        self.write(&mut out);
        out
    }

    fn write(&self, out: &mut String) {
        out.push('<');
        out.push_str(&self.name);
        for (k, v) in &self.attrs {
            out.push(' ');
            out.push_str(k);
            out.push_str("=\"");
            out.push_str(&escape_attr(v));
            out.push('"');
        }
        if self.children.is_empty() {
            out.push_str("/>");
            return;
        }
        out.push('>');
        for node in &self.children {
            match node {
                Node::Element(e) => e.write(out),
                Node::Text(t) => out.push_str(&escape_text(t)),
                Node::Raw(x) => out.push_str(x),
            }
        }
        out.push_str("</");
        out.push_str(&self.name);
        out.push('>');
    }
}

/// Drops characters XML 1.0 cannot represent; they would make the file unreadable.
fn strip_invalid(s: &str) -> String {
    s.chars()
        .filter(|&c| {
            matches!(c, '\t' | '\n' | '\r') || (c >= ' ' && c != '\u{FFFE}' && c != '\u{FFFF}')
        })
        .collect()
}

pub fn escape_text(s: &str) -> String {
    partial_escape(strip_invalid(s)).into_owned()
}

pub fn escape_attr(s: &str) -> String {
    escape(strip_invalid(s))
        .replace('\n', "&#10;")
        .replace('\t', "&#9;")
}

fn xml_err(e: impl std::fmt::Display) -> DocxError {
    DocxError::Xml(e.to_string())
}

fn open(e: &BytesStart) -> Result<Element, DocxError> {
    let name = String::from_utf8(e.name().as_ref().to_vec()).map_err(xml_err)?;
    let mut attrs = Vec::new();
    for attr in e.attributes() {
        let attr = attr.map_err(xml_err)?;
        let key = String::from_utf8(attr.key.as_ref().to_vec()).map_err(xml_err)?;
        let value = attr.unescape_value().map_err(xml_err)?.into_owned();
        attrs.push((key, value));
    }
    Ok(Element {
        name,
        attrs,
        children: Vec::new(),
    })
}

/// Parses a whole XML part and returns its root element.
pub fn parse(xml: &str) -> Result<Element, DocxError> {
    let mut reader = Reader::from_str(xml.trim_start_matches('\u{feff}'));
    let mut stack: Vec<Element> = Vec::new();
    let mut root = None;

    loop {
        let closed = match reader.read_event().map_err(xml_err)? {
            Event::Start(e) => {
                if stack.len() >= MAX_DEPTH {
                    return Err(DocxError::Xml("nesting is too deep".into()));
                }
                stack.push(open(&e)?);
                None
            }
            Event::Empty(e) => Some(open(&e)?),
            Event::End(_) => stack.pop(),
            Event::Text(t) => {
                if let Some(parent) = stack.last_mut() {
                    let text = t.unescape().map_err(xml_err)?.into_owned();
                    parent.children.push(Node::Text(text));
                }
                None
            }
            Event::CData(t) => {
                if let Some(parent) = stack.last_mut() {
                    let text = String::from_utf8(t.into_inner().into_owned()).map_err(xml_err)?;
                    parent.children.push(Node::Text(text));
                }
                None
            }
            Event::Eof => break,
            _ => None,
        };
        if let Some(element) = closed {
            match stack.last_mut() {
                Some(parent) => parent.children.push(Node::Element(element)),
                None if root.is_none() => root = Some(element),
                None => return Err(DocxError::Xml("more than one root element".into())),
            }
        }
    }
    if !stack.is_empty() {
        return Err(DocxError::Xml("unexpected end of file".into()));
    }
    root.ok_or_else(|| DocxError::Xml("no root element".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_unknown_content() {
        let xml = r#"<a x:y="1 &amp; 2"><b/> t &lt; u <c>é</c></a>"#;
        assert_eq!(parse(xml).unwrap().to_xml(), xml);
    }

    #[test]
    fn rejects_broken_and_too_deep_xml() {
        assert!(parse("<a><b></a>").is_err());
        assert!(parse("<a>").is_err());
        assert!(parse(&"<a>".repeat(5000)).is_err());
    }

    #[test]
    fn drops_control_characters() {
        assert_eq!(escape_text("a\u{1}b&"), "ab&amp;");
    }
}

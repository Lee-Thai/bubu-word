//! Tables of contents: a `TOC` field whose result spreads over many paragraphs.

use bubu_docx_model::{Inline, Link, Paragraph, Run, RunProps, Toc};

use super::body::{is_marker, push_run, text_of};
use super::field::raw_text;
use super::props::{read_paragraph_props, read_run_props};
use super::Context;
use crate::xml::{Element, Node};

/// The end of the field, for entries that had it in the paragraph after them.
const END: &str = r#"<w:r><w:fldChar w:fldCharType="end"/></w:r>"#;

pub struct Found {
    pub toc: Toc,
    /// How many elements belong to it.
    pub length: usize,
    /// The paragraph after the last entry, without the end of the field that Word puts
    /// into it.
    pub rest: Option<Element>,
    /// All entries as they are in the file.
    xml: String,
}

/// A table of contents of the file, and how it is written there.
pub struct Stored {
    pub toc: Toc,
    pub xml: String,
}

/// Finds all tables of contents, except in tables.
pub fn stored(body: &Element, context: &Context) -> Vec<Stored> {
    let mut found = Vec::new();
    let elements: Vec<&Element> = body.elements().collect();
    for (index, e) in elements.iter().enumerate() {
        if let Some((_, content)) = toc_container(e) {
            found.extend(stored(content, context));
        } else if let Some(Found { toc, xml, .. }) = read_toc(&elements[index..], context) {
            found.push(Stored { toc, xml });
        }
    }
    found
}

/// The properties and the content of the container around a ready-made table of contents.
pub fn toc_container(e: &Element) -> Option<(&Element, &Element)> {
    let props = e.child("w:sdtPr").filter(|_| e.name == "w:sdt")?;
    let gallery = props.child("w:docPartObj")?.child_val("w:docPartGallery")?;
    (gallery == "Table of Contents").then_some((props, e.child("w:sdtContent")?))
}

/// Splits a field code at spaces, outside of quotes.
fn words(code: &str) -> Vec<String> {
    let mut words = vec![String::new()];
    let mut quoted = false;
    for c in code.chars() {
        match c {
            '"' => quoted = !quoted,
            c if c.is_whitespace() && !quoted => words.push(String::new()),
            c => words.last_mut().expect("never empty").push(c),
        }
    }
    words.retain(|w| !w.is_empty());
    words
}

/// Whether the editor can build the entries itself: from headings, and with page numbers.
/// Lists of figures and the like use other switches.
fn is_supported(code: &str) -> bool {
    let words = words(code);
    let mut words = words.iter();
    words.next().is_some_and(|w| w.eq_ignore_ascii_case("TOC"))
        && words.filter(|w| w.starts_with('\\')).all(|w| {
            let switch = w.to_ascii_lowercase();
            ["\\o", "\\h", "\\z", "\\u", "\\w", "\\x", "\\t", "\\*"].contains(&switch.as_str())
        })
}

/// The bookmark a field inside an entry refers to.
fn target_of(code: &str) -> Option<String> {
    let words = words(code);
    match words.first()?.to_ascii_uppercase().as_str() {
        "PAGEREF" => words.get(1).cloned(),
        "HYPERLINK" => {
            let at = words.iter().position(|w| w == "\\l")?;
            words.get(at + 1).cloned()
        }
        _ => None,
    }
}

struct Field {
    code: String,
    in_result: bool,
}

/// Follows the fields through the paragraphs. Every step returns `None` for content that
/// a table of contents of the editor could not hold.
struct Walker<'a> {
    context: &'a Context<'a>,
    fields: Vec<Field>,
    /// The field code, once all of it was read.
    code: Option<String>,
    started: bool,
}

impl Walker<'_> {
    fn ended(&self) -> bool {
        self.started && self.fields.is_empty()
    }

    fn run(&mut self, r: &Element, link: Option<&Link>, out: &mut Vec<Inline>) -> Option<()> {
        let props = read_run_props(r.child("w:rPr"), self.context.theme);
        for part in r.elements() {
            if self.ended() {
                return None;
            }
            match (part.name.as_str(), part.attr("w:fldCharType")) {
                ("w:rPr" | "w:lastRenderedPageBreak", _) => {}
                ("w:fldChar", Some("begin")) => {
                    if !part.children.is_empty() || part.attr("w:fldLock").is_some() {
                        return None;
                    }
                    self.started = true;
                    self.fields.push(Field {
                        code: String::new(),
                        in_result: false,
                    });
                }
                ("w:fldChar", Some("separate")) => {
                    let is_toc = self.fields.len() == 1;
                    let field = self.fields.last_mut()?;
                    field.in_result = true;
                    if is_toc {
                        self.code = Some(field.code.clone()).filter(|code| is_supported(code));
                        self.code.as_ref()?;
                    }
                }
                ("w:fldChar", Some("end")) => {
                    self.fields.pop()?;
                    self.code.as_ref()?;
                }
                ("w:instrText", _) => {
                    let field = self.fields.last_mut().filter(|f| !f.in_result)?;
                    field.code.push_str(&raw_text(part));
                }
                ("w:t", _) => self.text(&text_of(part), &props, link, out)?,
                ("w:tab", _) => self.text("\t", &props, link, out)?,
                ("w:br" | "w:cr", _) if part.attr("w:type").is_none() => {
                    self.text("\n", &props, link, out)?
                }
                ("w:noBreakHyphen", _) => self.text("\u{2011}", &props, link, out)?,
                ("w:softHyphen", _) => self.text("\u{ad}", &props, link, out)?,
                _ => return None,
            }
        }
        Some(())
    }

    fn text(
        &self,
        text: &str,
        props: &RunProps,
        link: Option<&Link>,
        out: &mut Vec<Inline>,
    ) -> Option<()> {
        if self.fields.is_empty() || self.fields.iter().any(|f| !f.in_result) {
            return None;
        }
        let from_field = || {
            let anchor = self.fields[1..].iter().find_map(|f| target_of(&f.code))?;
            Some(Link {
                anchor: Some(anchor),
                ..Link::default()
            })
        };
        push_run(
            out,
            Run {
                text: text.to_string(),
                props: props.clone(),
                link: link.cloned().or_else(from_field).map(Box::new),
            },
        );
        Some(())
    }

    /// Reads a paragraph up to the end of the field. Also returns what comes after it.
    fn paragraph<'e>(&mut self, p: &'e Element) -> Option<(Vec<Inline>, &'e [Node])> {
        let mut out = Vec::new();
        for (index, node) in p.children.iter().enumerate() {
            let Node::Element(e) = node else { continue };
            if self.ended() {
                return Some((out, &p.children[index..]));
            }
            match e.name.as_str() {
                "w:pPr" | "w:proofErr" => {}
                "w:r" => self.run(e, None, &mut out)?,
                "w:hyperlink" => {
                    let anchor = e.attr("w:anchor").filter(|_| e.attr("r:id").is_none())?;
                    let link = Link {
                        anchor: Some(anchor.to_string()),
                        ..Link::default()
                    };
                    for child in e.elements() {
                        match child.name.as_str() {
                            "w:r" => self.run(child, Some(&link), &mut out)?,
                            "w:proofErr" => {}
                            name if is_marker(name) => {}
                            _ => return None,
                        }
                    }
                }
                name if is_marker(name) => {}
                _ => return None,
            }
            if !self.started && e.name == "w:r" {
                return None;
            }
        }
        Some((out, &[]))
    }
}

/// Links the whole entry to its heading, also when only the page number does.
fn link_all(content: &mut [Inline]) {
    let link = content.iter().find_map(|i| match i {
        Inline::Text(run) => run.link.clone(),
        _ => None,
    });
    for inline in content {
        if let Inline::Text(run) = inline {
            run.link.clone_from(&link);
        }
    }
}

/// Reads a table of contents that starts with the first element.
pub fn read_toc(elements: &[&Element], context: &Context) -> Option<Found> {
    let mut walker = Walker {
        context,
        fields: Vec::new(),
        code: None,
        started: false,
    };
    let mut toc = Toc::default();
    let mut xml = String::new();
    for (index, p) in elements.iter().enumerate() {
        if p.name != "w:p" {
            return None;
        }
        let (mut content, after) = walker.paragraph(p)?;
        if !walker.started {
            return None;
        }
        toc.code = walker.code.clone().unwrap_or_default();
        if walker.ended() && content.is_empty() && index > 0 {
            // Word puts the end of the field in front of the text that follows.
            let props = p.child("w:pPr").cloned().map(Node::Element);
            let mut rest = Element {
                children: props.into_iter().chain(after.iter().cloned()).collect(),
                ..(*p).clone()
            };
            rest.attrs.clear();
            let close = xml.rfind("</w:p>")?;
            xml.insert_str(close, END);
            return Some(Found {
                toc,
                length: index + 1,
                rest: Some(rest),
                xml,
            });
        }
        let props = p.child("w:pPr");
        let is_content = |n: &Node| matches!(n, Node::Element(e) if !is_marker(&e.name));
        if props.is_some_and(|p| p.child("w:sectPr").is_some()) || after.iter().any(is_content) {
            return None;
        }
        link_all(&mut content);
        toc.entries.push(Paragraph {
            props: read_paragraph_props(props, context.theme),
            content,
        });
        xml.push_str(&p.to_xml());
        if walker.ended() {
            return Some(Found {
                toc,
                length: index + 1,
                rest: None,
                xml,
            });
        }
    }
    None
}

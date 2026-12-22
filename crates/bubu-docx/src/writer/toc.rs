//! Tables of contents, and the bookmarks their entries lead to.

use std::collections::HashSet;

use bubu_docx_model::{Block, Document, Inline, OpaqueKind, Paragraph, Run, Toc};

use super::body::{open_run, text_element, write_run};
use super::props::paragraph_props;
use super::Parts;
use crate::reader::toc::Stored;
use crate::template::TOC_HEADING;
use crate::xml::escape_attr;

#[derive(Default)]
pub struct Tocs {
    /// Those of the file, to write them back as they were unless they changed.
    stored: Vec<Stored>,
    /// Ids of the style for titles of a table of contents.
    title_styles: Vec<String>,
    /// Names of the bookmarks that were written, which have to be unique.
    names: HashSet<String>,
    next_id: u32,
}

impl Tocs {
    pub fn new(doc: &Document, stored: Vec<Stored>) -> Self {
        let titles = doc.styles.iter();
        Tocs {
            stored,
            title_styles: titles
                .filter(|s| s.name.eq_ignore_ascii_case(TOC_HEADING))
                .map(|s| s.id.clone())
                .collect(),
            names: HashSet::new(),
            next_id: highest_id(doc) + 1,
        }
    }

    /// Opens a bookmark. The id closes it again.
    pub fn open_bookmark(&mut self, name: &str, out: &mut String) -> Option<u32> {
        if name.is_empty() || !self.names.insert(name.to_string()) {
            return None;
        }
        let id = self.next_id;
        self.next_id += 1;
        let name = escape_attr(name);
        out.push_str(&format!(
            r#"<w:bookmarkStart w:id="{id}" w:name="{name}"/>"#
        ));
        Some(id)
    }

    pub fn is_title(&self, p: &Paragraph) -> bool {
        let style = p.props.style.as_ref();
        style.is_some_and(|id| self.title_styles.contains(id))
    }
}

pub fn close_bookmark(id: Option<u32>, out: &mut String) {
    if let Some(id) = id {
        out.push_str(&format!(r#"<w:bookmarkEnd w:id="{id}"/>"#));
    }
}

/// The highest id of all bookmarks that are kept as raw XML.
fn highest_id(doc: &Document) -> u32 {
    let mut highest = 0;
    let mut look = |xml: &str| {
        for rest in xml.split(" w:id=\"").skip(1) {
            let id = rest.split('"').next().and_then(|id| id.parse().ok());
            highest = highest.max(id.unwrap_or(0));
        }
    };
    doc.visit_paragraphs(&mut |p| {
        for inline in &p.content {
            match inline {
                Inline::Opaque(o) if o.kind != OpaqueKind::Image => look(&o.xml),
                _ => {}
            }
        }
    });
    for block in &doc.blocks {
        if let Block::Opaque(o) = block {
            look(&o.xml);
        }
    }
    highest.min(u32::MAX / 2)
}

/// Opens the container that Word recognizes ready-made tables of contents by.
pub fn open_container(props: &str, out: &mut String) {
    out.push_str("<w:sdt>");
    out.push_str(props);
    out.push_str("<w:sdtContent>");
}

pub fn write_toc(toc: &Toc, parts: &mut Parts, out: &mut String) {
    let same = |s: &&Stored| s.toc.code == toc.code && s.toc.entries == toc.entries;
    if let Some(old) = parts.tocs.stored.iter().find(same) {
        out.push_str(&old.xml);
    } else {
        write_entries(toc, parts, out);
    }
    if toc.sdt.is_some() {
        out.push_str("</w:sdtContent></w:sdt>");
    }
}

fn write_entries(toc: &Toc, parts: &mut Parts, out: &mut String) {
    let code = toc.code.split_whitespace();
    let linked = code.clone().any(|w| w.eq_ignore_ascii_case("\\h"));
    let empty = [Paragraph::default()];
    let entries = if toc.entries.is_empty() {
        &empty[..]
    } else {
        &toc.entries[..]
    };
    for (index, entry) in entries.iter().enumerate() {
        out.push_str("<w:p>");
        let props = paragraph_props(&entry.props, None);
        if !props.is_empty() {
            out.push_str(&format!("<w:pPr>{props}</w:pPr>"));
        }
        if index == 0 {
            field_char("begin", &Run::default(), out);
            out.push_str("<w:r>");
            out.push_str(&text_element("instrText", &toc.code));
            out.push_str("</w:r>");
            field_char("separate", &Run::default(), out);
        }
        write_entry(entry, linked, parts, out);
        if index + 1 == entries.len() {
            field_char("end", &Run::default(), out);
        }
        out.push_str("</w:p>");
    }
}

fn field_char(kind: &str, like: &Run, out: &mut String) {
    open_run(&like.props, out);
    out.push_str(&format!(r#"<w:fldChar w:fldCharType="{kind}"/></w:r>"#));
}

fn write_entry(entry: &Paragraph, linked: bool, parts: &mut Parts, out: &mut String) {
    let runs: Vec<&Run> = entry
        .content
        .iter()
        .filter_map(|inline| match inline {
            Inline::Text(run) if !run.text.is_empty() => Some(run),
            _ => None,
        })
        .collect();
    let link = runs.iter().find_map(|run| run.link.as_deref());
    let anchor = link.and_then(|link| link.anchor.as_deref());
    if let Some(link) = link.filter(|_| linked) {
        out.push_str(&parts.links.open(link));
    }
    // Everything after the last tab is the page.
    let page_run = runs.iter().rposition(|run| run.text.contains('\t'));
    for (index, run) in runs.iter().enumerate() {
        let (text, page) = match page_run {
            Some(at) if index == at => run.text.split_at(run.text.rfind('\t').map_or(0, |i| i + 1)),
            Some(at) if index > at => ("", run.text.as_str()),
            _ => (run.text.as_str(), ""),
        };
        let part = |text: &str| Run {
            text: text.to_string(),
            props: run.props.clone(),
            link: None,
        };
        write_run(&part(text), out);
        match anchor {
            Some(anchor) if !page.is_empty() => {
                field_char("begin", run, out);
                open_run(&run.props, out);
                out.push_str(&text_element(
                    "instrText",
                    &format!(" PAGEREF {anchor} \\h "),
                ));
                out.push_str("</w:r>");
                field_char("separate", run, out);
                write_run(&part(page), out);
                field_char("end", run, out);
            }
            _ => write_run(&part(page), out),
        }
    }
    if link.is_some() && linked {
        out.push_str("</w:hyperlink>");
    }
}

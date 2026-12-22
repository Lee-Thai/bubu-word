use bubu_docx_model::{
    Block, Field, Inline, OpaqueKind, Paragraph, Run, RunProps, Toc, PAGE_BREAK,
};

use super::props::{paragraph_props, run_props};
use super::table::write_table;
use super::toc::{close_bookmark, open_container, write_toc};
use super::Parts;
use crate::xml::escape_text;

pub fn write_blocks(blocks: &[Block], parts: &mut Parts) -> String {
    let mut out = String::new();
    let mut blocks = blocks.iter().peekable();
    let mut opened = false;
    while let Some(block) = blocks.next() {
        match block {
            Block::Paragraph(p) => {
                // A section break goes back into the paragraph it followed.
                let section = match blocks.peek() {
                    Some(Block::Opaque(o)) if o.kind == OpaqueKind::Section => {
                        blocks.next();
                        Some(parts.sections.update(&o.xml))
                    }
                    _ => None,
                };
                // The title of a table of contents is part of its container.
                if let Some(Block::Toc(Toc { sdt: Some(sdt), .. })) = blocks.peek() {
                    if section.is_none() && parts.tocs.is_title(p) {
                        open_container(sdt, &mut out);
                        opened = true;
                    }
                }
                write_paragraph(p, section.as_deref(), parts, &mut out);
            }
            Block::Toc(toc) => {
                if let Some(sdt) = toc.sdt.as_ref().filter(|_| !opened) {
                    open_container(sdt, &mut out);
                }
                opened = false;
                write_toc(toc, parts, &mut out);
            }
            Block::Table(table) => write_table(table, parts, &mut out),
            Block::Opaque(o) if o.kind == OpaqueKind::Section => {
                let section = parts.sections.update(&o.xml);
                write_paragraph(&Paragraph::default(), Some(&section), parts, &mut out);
            }
            Block::Opaque(o) => out.push_str(&o.xml),
        }
    }
    out
}

fn write_paragraph(p: &Paragraph, section: Option<&str>, parts: &mut Parts, out: &mut String) {
    out.push_str("<w:p>");
    let props = paragraph_props(&p.props, section);
    if !props.is_empty() {
        out.push_str("<w:pPr>");
        out.push_str(&props);
        out.push_str("</w:pPr>");
    }
    let bookmark = p.props.bookmark.as_deref();
    let bookmark = bookmark.and_then(|name| parts.tocs.open_bookmark(name, out));
    let mut link = None;
    for inline in &p.content {
        let next = match inline {
            Inline::Text(run) if !run.text.is_empty() => run.link.as_deref(),
            _ => None,
        };
        if next != link {
            if link.is_some() {
                out.push_str("</w:hyperlink>");
            }
            if let Some(link) = next {
                out.push_str(&parts.links.open(link));
            }
            link = next;
        }
        match inline {
            Inline::Text(run) => write_run(run, out),
            Inline::Image(image) => out.push_str(&parts.pictures.write(image)),
            Inline::Field(field) => write_field(field, out),
            Inline::Opaque(o) => out.push_str(&o.xml),
        }
    }
    if link.is_some() {
        out.push_str("</w:hyperlink>");
    }
    close_bookmark(bookmark, out);
    out.push_str("</w:p>");
}

pub fn open_run(props: &RunProps, out: &mut String) {
    out.push_str("<w:r>");
    let props = run_props(props);
    if !props.is_empty() {
        out.push_str("<w:rPr>");
        out.push_str(&props);
        out.push_str("</w:rPr>");
    }
}

pub fn text_element(name: &str, text: &str) -> String {
    let text = escape_text(text);
    format!("<w:{name} xml:space=\"preserve\">{text}</w:{name}>")
}

fn write_field(field: &Field, out: &mut String) {
    let mut part = |xml: &str| {
        open_run(&field.props, out);
        out.push_str(xml);
        out.push_str("</w:r>");
    };
    part(r#"<w:fldChar w:fldCharType="begin"/>"#);
    part(&text_element("instrText", &field.code));
    part(r#"<w:fldChar w:fldCharType="separate"/>"#);
    part(&text_element("t", &field.text));
    part(r#"<w:fldChar w:fldCharType="end"/>"#);
}

pub fn write_run(run: &Run, out: &mut String) {
    if run.text.is_empty() {
        return;
    }
    open_run(&run.props, out);
    let mut text = String::new();
    for c in run.text.chars() {
        match c {
            '\t' | '\n' | PAGE_BREAK => {
                flush_text(&mut text, out);
                out.push_str(match c {
                    '\t' => "<w:tab/>",
                    '\n' => "<w:br/>",
                    _ => r#"<w:br w:type="page"/>"#,
                });
            }
            c => text.push(c),
        }
    }
    flush_text(&mut text, out);
    out.push_str("</w:r>");
}

fn flush_text(text: &mut String, out: &mut String) {
    if !text.is_empty() {
        out.push_str("<w:t xml:space=\"preserve\">");
        out.push_str(&escape_text(text));
        out.push_str("</w:t>");
        text.clear();
    }
}

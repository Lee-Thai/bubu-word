use bubu_docx_model::{Block, Inline, OpaqueKind, Paragraph, Run, PAGE_BREAK};

use super::props::{paragraph_props, run_props};
use super::table::write_table;
use super::Parts;
use crate::xml::escape_text;

pub fn write_blocks(blocks: &[Block], parts: &mut Parts) -> String {
    let mut out = String::new();
    let mut blocks = blocks.iter().peekable();
    while let Some(block) = blocks.next() {
        match block {
            Block::Paragraph(p) => {
                // A section break goes back into the paragraph it followed.
                let section = match blocks.peek() {
                    Some(Block::Opaque(o)) if o.kind == OpaqueKind::Section => {
                        blocks.next();
                        Some(o.xml.as_str())
                    }
                    _ => None,
                };
                write_paragraph(p, section, parts, &mut out);
            }
            Block::Table(table) => write_table(table, parts, &mut out),
            Block::Opaque(o) if o.kind == OpaqueKind::Section => {
                write_paragraph(&Paragraph::default(), Some(&o.xml), parts, &mut out);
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
            Inline::Opaque(o) => out.push_str(&o.xml),
        }
    }
    if link.is_some() {
        out.push_str("</w:hyperlink>");
    }
    out.push_str("</w:p>");
}

fn write_run(run: &Run, out: &mut String) {
    if run.text.is_empty() {
        return;
    }
    out.push_str("<w:r>");
    let props = run_props(&run.props);
    if !props.is_empty() {
        out.push_str("<w:rPr>");
        out.push_str(&props);
        out.push_str("</w:rPr>");
    }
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

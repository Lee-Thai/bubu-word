use bubu_docx_model::{Block, Inline, OpaqueKind, Paragraph, Run};

use super::images::Pictures;
use super::props::{paragraph_props, run_props};
use super::table::write_table;
use crate::xml::escape_text;

pub fn write_blocks(blocks: &[Block], pictures: &mut Pictures) -> String {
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
                write_paragraph(p, section, pictures, &mut out);
            }
            Block::Table(table) => write_table(table, pictures, &mut out),
            Block::Opaque(o) if o.kind == OpaqueKind::Section => {
                write_paragraph(&Paragraph::default(), Some(&o.xml), pictures, &mut out);
            }
            Block::Opaque(o) => out.push_str(&o.xml),
        }
    }
    out
}

fn write_paragraph(
    p: &Paragraph,
    section: Option<&str>,
    pictures: &mut Pictures,
    out: &mut String,
) {
    out.push_str("<w:p>");
    let props = paragraph_props(&p.props, section);
    if !props.is_empty() {
        out.push_str("<w:pPr>");
        out.push_str(&props);
        out.push_str("</w:pPr>");
    }
    for inline in &p.content {
        match inline {
            Inline::Text(run) => write_run(run, out),
            Inline::Image(image) => out.push_str(&pictures.write(image)),
            Inline::Opaque(o) => out.push_str(&o.xml),
        }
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
            '\t' | '\n' => {
                flush_text(&mut text, out);
                out.push_str(if c == '\t' { "<w:tab/>" } else { "<w:br/>" });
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

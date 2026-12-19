//! Paragraphs, runs and opaque content.

use bubu_docx_model::{
    Block, Image, Inline, OpaqueBlock, OpaqueInline, OpaqueKind, Paragraph, Run, RunProps,
};

use super::props::{read_paragraph_props, read_run_props};
use super::table::read_table;
use super::Context;
use crate::picture::Picture;
use crate::xml::{Element, Node};

pub fn read_blocks(body: &Element, context: &Context) -> Vec<Block> {
    let mut blocks = Vec::new();
    for e in body.elements() {
        match e.name.as_str() {
            "w:p" => {
                blocks.push(Block::Paragraph(read_paragraph(e, context)));
                // A section break is stored inside the last paragraph of the section.
                // It is kept apart so that editing that paragraph cannot duplicate it.
                if let Some(section) = e.child("w:pPr").and_then(|p| p.child("w:sectPr")) {
                    blocks.push(opaque(OpaqueKind::Section, section, vec![]));
                }
            }
            // The final section stays in the package and is written back from there.
            "w:sectPr" => {}
            "w:proofErr" | "w:tcPr" => {}
            "w:tbl" => blocks.push(match read_table(e, context) {
                Some(table) => Block::Table(Box::new(table)),
                None => opaque(OpaqueKind::Table, e, table_preview(e)),
            }),
            name if is_marker(name) => blocks.push(opaque(OpaqueKind::Marker, e, vec![])),
            _ => {
                let text = collect_text(e);
                let rows = text.lines().map(|l| vec![l.to_string()]).collect();
                blocks.push(opaque(OpaqueKind::Other, e, rows));
            }
        }
    }
    blocks
}

fn opaque(kind: OpaqueKind, e: &Element, preview: Vec<Vec<String>>) -> Block {
    Block::Opaque(OpaqueBlock {
        kind,
        xml: e.to_xml(),
        preview,
    })
}

fn table_preview(table: &Element) -> Vec<Vec<String>> {
    table
        .elements()
        .filter(|e| e.name == "w:tr")
        .map(|row| {
            row.elements()
                .filter(|e| e.name == "w:tc")
                .map(|cell| collect_text(cell).trim_end().to_string())
                .collect()
        })
        .collect()
}

/// Content without any visible text of its own.
pub fn is_marker(name: &str) -> bool {
    name.starts_with("w:bookmark")
        || name.starts_with("w:comment")
        || name.starts_with("w:moveFromRange")
        || name.starts_with("w:moveToRange")
        || name.starts_with("w:customXml") && name.contains("Range")
        || name.starts_with("w:perm")
        || matches!(name, "w:del" | "w:moveFrom")
}

fn read_paragraph(p: &Element, context: &Context) -> Paragraph {
    let mut content = Vec::new();
    for e in p.elements() {
        match e.name.as_str() {
            "w:pPr" | "w:proofErr" => {}
            "w:r" => read_run(e, context, &mut content),
            name => {
                let kind = match name {
                    "w:hyperlink" => OpaqueKind::Link,
                    n if is_marker(n) => OpaqueKind::Marker,
                    _ => OpaqueKind::Other,
                };
                let text = match kind {
                    OpaqueKind::Marker => String::new(),
                    _ => collect_text(e),
                };
                content.push(Inline::Opaque(OpaqueInline {
                    kind,
                    xml: e.to_xml(),
                    text,
                }));
            }
        }
    }
    Paragraph {
        props: read_paragraph_props(p.child("w:pPr"), &context.fonts),
        content,
    }
}

/// Reads a run. Children the editor cannot handle become opaque runs of their own.
fn read_run(r: &Element, context: &Context, out: &mut Vec<Inline>) {
    let rpr = r.child("w:rPr");
    let props = read_run_props(rpr, &context.fonts);
    for e in r.elements() {
        let line_break = matches!(e.attr("w:type"), None | Some("textWrapping"));
        match e.name.as_str() {
            "w:rPr" | "w:lastRenderedPageBreak" => {}
            "w:t" => push_text(out, &props, &text_of(e)),
            "w:tab" => push_text(out, &props, "\t"),
            "w:cr" => push_text(out, &props, "\n"),
            "w:br" if line_break => push_text(out, &props, "\n"),
            "w:noBreakHyphen" => push_text(out, &props, "\u{2011}"),
            "w:softHyphen" => push_text(out, &props, "\u{ad}"),
            name => {
                let kind = match name {
                    "w:drawing" | "w:pict" | "w:object" | "mc:AlternateContent" => {
                        OpaqueKind::Image
                    }
                    "w:br" if e.attr("w:type") == Some("page") => OpaqueKind::PageBreak,
                    "w:footnoteReference" | "w:endnoteReference" => OpaqueKind::Note,
                    "w:fldChar" | "w:instrText" | "w:commentReference" | "w:annotationRef" => {
                        OpaqueKind::Marker
                    }
                    _ => OpaqueKind::Other,
                };
                let mut children: Vec<Node> = Vec::new();
                children.extend(rpr.cloned().map(Node::Element));
                children.push(Node::Element(e.clone()));
                let run = Element {
                    name: "w:r".into(),
                    attrs: vec![],
                    children,
                };
                if let Some(image) = read_image(&run, context) {
                    out.push(Inline::Image(image));
                    continue;
                }
                out.push(Inline::Opaque(OpaqueInline {
                    kind,
                    xml: run.to_xml(),
                    text: String::new(),
                }));
            }
        }
    }
}

/// The picture of a run, when the editor can show and change it.
fn read_image(run: &Element, context: &Context) -> Option<Image> {
    let picture = Picture::read(run)?;
    let (_, id) = context
        .images
        .iter()
        .find(|(rel, _)| *rel == picture.relationship)?;
    Some(Image {
        id: id.clone(),
        width: picture.width,
        height: picture.height,
        crop: picture.crop,
        xml: run.to_xml(),
    })
}

/// Appends text, merging it into the previous run when the formatting is the same.
fn push_text(out: &mut Vec<Inline>, props: &RunProps, text: &str) {
    if text.is_empty() {
        return;
    }
    match out.last_mut() {
        Some(Inline::Text(last)) if last.props == *props => last.text.push_str(text),
        _ => out.push(Inline::Text(Run {
            text: text.to_string(),
            props: props.clone(),
        })),
    }
}

fn text_of(e: &Element) -> String {
    e.children
        .iter()
        .filter_map(|n| match n {
            // Line ends inside w:t are plain white space, not line breaks.
            Node::Text(t) => Some(t.replace("\r\n", " ").replace(['\n', '\r'], " ")),
            _ => None,
        })
        .collect()
}

/// Visible text of any element, for read-only previews.
pub fn collect_text(e: &Element) -> String {
    let mut out = String::new();
    append_text(e, &mut out);
    out
}

fn append_text(e: &Element, out: &mut String) {
    match e.name.as_str() {
        "w:t" => out.push_str(&text_of(e)),
        "w:tab" => out.push('\t'),
        "w:br" | "w:cr" => out.push('\n'),
        "w:pPr" | "w:rPr" | "w:sdtPr" | "w:del" | "w:instrText" | "mc:Fallback" => {}
        name => {
            e.elements().for_each(|child| append_text(child, out));
            if name == "w:p" {
                out.push('\n');
            }
        }
    }
}

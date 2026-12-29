//! Paragraphs, runs and opaque content.

use bubu_docx_model::{
    Block, Image, Inline, Link, OpaqueBlock, OpaqueInline, OpaqueKind, Paragraph, Run, RunProps,
    PAGE_BREAK,
};

use super::field::{read_complex, read_simple};
use super::headers::read_section;
use super::props::{read_paragraph_props, read_run_props};
use super::table::read_table;
use super::toc::{read_toc, toc_container};
use super::{shapes, Context};
use crate::hangul;
use crate::picture::Picture;
use crate::xml::{Element, Node};

pub fn read_blocks(body: &Element, context: &Context) -> Vec<Block> {
    let mut blocks = Vec::new();
    let elements: Vec<&Element> = body.elements().collect();
    let mut index = 0;
    while let Some(&e) = elements.get(index) {
        if let Some(found) = read_toc(&elements[index..], context) {
            blocks.push(Block::Toc(found.toc));
            if let Some(rest) = found.rest {
                push_paragraph(&rest, context, &mut blocks);
            }
            index += found.length;
            continue;
        }
        index += 1;
        match e.name.as_str() {
            "w:p" => push_paragraph(e, context, &mut blocks),
            "w:sdt" if toc_container(e).is_some() => {
                let (props, content) = toc_container(e).expect("just checked");
                let mut inner = read_blocks(content, context);
                let mut tocs = inner.iter_mut().filter_map(|b| match b {
                    Block::Toc(toc) => Some(toc),
                    _ => None,
                });
                match (tocs.next(), tocs.next()) {
                    (Some(toc), None) => {
                        toc.sdt = Some(props.to_xml());
                        blocks.append(&mut inner);
                    }
                    _ => blocks.push(other(e)),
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
            _ => blocks.push(other(e)),
        }
    }
    blocks
}

fn push_paragraph(e: &Element, context: &Context, blocks: &mut Vec<Block>) {
    blocks.push(Block::Paragraph(read_paragraph(e, context)));
    // A section break is stored inside the last paragraph of the section. It is kept
    // apart so that editing that paragraph cannot duplicate it.
    if let Some(section) = e.child("w:pPr").and_then(|p| p.child("w:sectPr")) {
        blocks.push(Block::Opaque(OpaqueBlock {
            kind: OpaqueKind::Section,
            xml: section.to_xml(),
            preview: vec![],
            section: Some(Box::new(read_section(section, &context.headers))),
        }));
    }
}

/// Something the editor only shows.
fn other(e: &Element) -> Block {
    let text = collect_text(e);
    let rows = text.lines().map(|l| vec![l.to_string()]).collect();
    opaque(OpaqueKind::Other, e, rows)
}

fn opaque(kind: OpaqueKind, e: &Element, preview: Vec<Vec<String>>) -> Block {
    Block::Opaque(OpaqueBlock {
        kind,
        xml: e.to_xml(),
        preview,
        section: None,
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
    let mut skip = 0;
    for (index, node) in p.children.iter().enumerate() {
        let Node::Element(e) = node else { continue };
        if index < skip {
            continue;
        }
        match e.name.as_str() {
            "w:pPr" | "w:proofErr" => {}
            "w:r" => match read_complex(&p.children[index..], context.theme) {
                Some((field, length)) => {
                    content.push(Inline::Field(field));
                    skip = index + length;
                }
                None => read_run(e, context, &mut content),
            },
            name => {
                if name == "w:hyperlink" {
                    if let Some(runs) = read_link(e, context) {
                        runs.into_iter().for_each(|run| push_run(&mut content, run));
                        continue;
                    }
                }
                if name == "w:fldSimple" {
                    if let Some(field) = read_simple(e, context.theme) {
                        content.push(Inline::Field(field));
                        continue;
                    }
                }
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
                    drawing: None,
                }));
            }
        }
    }
    Paragraph {
        props: read_paragraph_props(p.child("w:pPr"), context.theme),
        content,
    }
}

/// A link around plain text. Links around pictures, fields and the like stay as they are.
fn read_link(e: &Element, context: &Context) -> Option<Vec<Run>> {
    let mut link = Link::default();
    for (name, value) in &e.attrs {
        match name.as_str() {
            "r:id" => {
                let (_, url) = context.links.iter().find(|(id, _)| id == value)?;
                link.url = Some(url.clone());
            }
            "w:anchor" => link.anchor = Some(value.clone()),
            "w:tooltip" => link.tooltip = Some(value.clone()),
            "w:history" => {}
            n if n.starts_with("xmlns") || n.starts_with("w:rsid") => {}
            _ => link.extra.push((name.clone(), value.clone())),
        }
    }
    if link.url.is_none() && link.anchor.is_none() {
        return None;
    }
    let mut content = Vec::new();
    for child in e.elements() {
        match child.name.as_str() {
            "w:r" => read_run(child, context, &mut content),
            "w:proofErr" => {}
            _ => return None,
        }
    }
    let runs: Option<Vec<Run>> = content
        .into_iter()
        .map(|inline| match inline {
            Inline::Text(run) => Some(Run {
                link: Some(Box::new(link.clone())),
                ..run
            }),
            _ => None,
        })
        .collect();
    runs.filter(|runs| !runs.is_empty())
}

/// Reads a run. Children the editor cannot handle become opaque runs of their own.
fn read_run(r: &Element, context: &Context, out: &mut Vec<Inline>) {
    let rpr = r.child("w:rPr");
    let props = read_run_props(rpr, context.theme);
    for e in r.elements() {
        let line_break = matches!(e.attr("w:type"), None | Some("textWrapping"));
        match e.name.as_str() {
            "w:rPr" | "w:lastRenderedPageBreak" => {}
            "w:t" => push_text(out, &props, &text_of(e)),
            "w:tab" => push_text(out, &props, "\t"),
            "w:cr" => push_text(out, &props, "\n"),
            "w:br" if line_break => push_text(out, &props, "\n"),
            "w:br" if e.attr("w:type") == Some("page") => {
                push_text(out, &props, PAGE_BREAK.encode_utf8(&mut [0; 4]))
            }
            "w:noBreakHyphen" => push_text(out, &props, "\u{2011}"),
            "w:softHyphen" => push_text(out, &props, "\u{ad}"),
            name => {
                let kind = match name {
                    "w:drawing" | "w:pict" | "w:object" | "mc:AlternateContent" => {
                        OpaqueKind::Image
                    }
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
                    drawing: shapes::read(&run, context).map(Box::new),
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
        float: picture.float,
        xml: run.to_xml(),
    })
}

pub fn push_text(out: &mut Vec<Inline>, props: &RunProps, text: &str) {
    let run = Run {
        text: text.to_string(),
        props: props.clone(),
        link: None,
    };
    push_run(out, run);
}

/// Appends text, merging it into the previous run when only the words differ.
pub fn push_run(out: &mut Vec<Inline>, run: Run) {
    if run.text.is_empty() {
        return;
    }
    match out.last_mut() {
        Some(Inline::Text(last)) if last.props == run.props && last.link == run.link => {
            last.text.push_str(&run.text)
        }
        _ => out.push(Inline::Text(run)),
    }
}

pub fn text_of(e: &Element) -> String {
    let text = e
        .children
        .iter()
        .filter_map(|n| match n {
            // Line ends inside w:t are plain white space, not line breaks.
            Node::Text(t) => Some(t.replace("\r\n", " ").replace(['\n', '\r'], " ")),
            _ => None,
        })
        .collect();
    hangul::compose(text)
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

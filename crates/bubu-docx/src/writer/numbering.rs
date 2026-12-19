use bubu_docx_model::{Block, Document, NumberingDef};

use crate::package::Package;
use crate::template::W_NS;
use crate::xml::{escape_attr, Element, Node};
use crate::DocxError;

/// Adds lists created in the editor to the numbering part, if a paragraph uses them.
pub fn add_new_lists(
    package: &mut Package,
    document: &str,
    doc: &Document,
) -> Result<(), DocxError> {
    let is_used = |id: u32| {
        doc.blocks.iter().any(|b| match b {
            Block::Paragraph(p) => p.props.list.is_some_and(|l| l.num_id == id),
            Block::Opaque(_) => false,
        })
    };
    let new: Vec<&NumberingDef> = doc
        .numbering
        .iter()
        .filter(|n| n.added && is_used(n.num_id))
        .collect();
    if new.is_empty() {
        return Ok(());
    }

    let path = match package.related_path(document, "numbering")? {
        Some(path) => path,
        None => package.add_related_part(document, "numbering")?,
    };
    let mut root = package
        .part(&path)
        .ok()
        .flatten()
        .unwrap_or_else(|| Element {
            name: "w:numbering".into(),
            attrs: vec![("xmlns:w".into(), W_NS.into())],
            children: vec![],
        });
    let first_abstract = root
        .elements()
        .filter_map(|e| e.attr("w:abstractNumId")?.parse::<u32>().ok())
        .max()
        .map_or(0, |max| max + 1);

    let mut definitions = String::new();
    let mut lists = String::new();
    for (next_abstract, list) in (first_abstract..).zip(new) {
        definitions.push_str(&abstract_xml(next_abstract, list));
        lists.push_str(&format!(
            "<w:num w:numId=\"{}\"><w:abstractNumId w:val=\"{next_abstract}\"/></w:num>",
            list.num_id
        ));
    }
    // The schema wants every abstractNum before the first num, and cleanup data last.
    let is_element = |n: &Node, names: &[&str]| matches!(n, Node::Element(e) if names.contains(&e.name.as_str()));
    let at = |names: &[&str], root: &Element| {
        root.children
            .iter()
            .position(|n| is_element(n, names))
            .unwrap_or(root.children.len())
    };
    let first_num = at(&["w:num", "w:numIdMacAtCleanup"], &root);
    root.children.insert(first_num, Node::Raw(definitions));
    let cleanup = at(&["w:numIdMacAtCleanup"], &root);
    root.children.insert(cleanup, Node::Raw(lists));
    package.set_part(&path, &root);
    Ok(())
}

fn abstract_xml(id: u32, list: &NumberingDef) -> String {
    let mut out =
        format!("<w:abstractNum w:abstractNumId=\"{id}\"><w:multiLevelType w:val=\"multilevel\"/>");
    for (i, level) in list.levels.iter().enumerate() {
        let first = if level.indent_first < 0 {
            format!("w:hanging=\"{}\"", level.indent_first.unsigned_abs())
        } else {
            format!("w:firstLine=\"{}\"", level.indent_first)
        };
        out.push_str(&format!(
            "<w:lvl w:ilvl=\"{i}\"><w:start w:val=\"{}\"/><w:numFmt w:val=\"{}\"/><w:lvlText w:val=\"{}\"/><w:lvlJc w:val=\"left\"/><w:pPr><w:ind w:left=\"{}\" {first}/></w:pPr></w:lvl>",
            level.start,
            escape_attr(&level.format),
            escape_attr(&level.text),
            level.indent_left,
        ));
    }
    out.push_str("</w:abstractNum>");
    out
}

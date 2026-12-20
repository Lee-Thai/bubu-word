use std::collections::BTreeSet;

use bubu_docx_model::{Document, Inline, Style, StyleKind, TableStyle};

use crate::package::Package;
use crate::template::{self, style_xml, BUILTIN_STYLES, W_NS};
use crate::xml::{escape_attr, Element, Node};
use crate::DocxError;

/// Adds built-in styles that the document uses but the file does not define.
pub fn add_missing_styles(
    package: &mut Package,
    document: &str,
    doc: &Document,
) -> Result<(), DocxError> {
    let path = package.related_path(document, "styles")?;
    let existing = match &path {
        Some(path) => package.part(path)?,
        None => None,
    };
    let mut used: BTreeSet<&str> = BTreeSet::new();
    doc.visit_paragraphs(&mut |p| used.extend(p.props.style.as_deref()));
    let mut used_by_text: BTreeSet<&str> = BTreeSet::new();
    doc.visit_paragraphs(&mut |p| {
        for inline in &p.content {
            match inline {
                Inline::Text(run) => used_by_text.extend(run.props.style.as_deref()),
                Inline::Field(field) => used_by_text.extend(field.props.style.as_deref()),
                _ => {}
            }
        }
    });
    let mut used_by_tables: BTreeSet<&str> = BTreeSet::new();
    doc.visit_tables(&mut |t| used_by_tables.extend(t.props.style.as_deref()));
    let is_defined = |id: &str| {
        existing
            .iter()
            .flat_map(Element::elements)
            .any(|e| e.name == "w:style" && e.attr("w:styleId") == Some(id))
    };
    let base = doc
        .styles
        .iter()
        .find(|s| s.is_default && s.kind == StyleKind::Paragraph)
        .map_or("Normal", |s| s.id.as_str());

    let mut added = String::new();
    for id in used.into_iter().filter(|id| !is_defined(id)) {
        let builtin = doc.styles.iter().find(|s| s.id == id).and_then(|s| {
            BUILTIN_STYLES
                .iter()
                .find(|b| b.1.eq_ignore_ascii_case(&s.name))
        });
        if let Some((_, name, props)) = builtin {
            added.push_str(&style_xml(
                &escape_attr(id),
                name,
                props,
                &escape_attr(base),
            ));
        }
    }
    for id in used_by_tables.into_iter().filter(|id| !is_defined(id)) {
        let is_grid =
            |s: &TableStyle| s.id == id && s.name.eq_ignore_ascii_case(template::TABLE_GRID);
        if doc.table_styles.iter().any(is_grid) {
            added.push_str(&template::table_grid_xml(&escape_attr(id)));
        }
    }
    for id in used_by_text.into_iter().filter(|id| !is_defined(id)) {
        let is_link = |s: &Style| s.id == id && s.name.eq_ignore_ascii_case(template::HYPERLINK);
        if doc.styles.iter().any(is_link) {
            added.push_str(&template::hyperlink_xml(&escape_attr(id)));
        }
    }
    if added.is_empty() {
        return Ok(());
    }

    let mut root = existing.unwrap_or_else(|| Element {
        name: "w:styles".into(),
        attrs: vec![("xmlns:w".into(), W_NS.into())],
        children: vec![],
    });
    root.children.push(Node::Raw(added));
    let path = match path {
        Some(path) => path,
        None => package.add_related_part(document, "styles")?,
    };
    package.set_part(&path, &root);
    Ok(())
}

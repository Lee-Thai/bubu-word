//! Styles with inheritance resolved, so the editor can display them directly.

use bubu_docx_model::{ParagraphProps, RunProps, Style, StyleKind};

use super::props::{is_on, read_paragraph_props, read_run_props, ThemeFonts};
use crate::template::{style_xml, BUILTIN_STYLES, W_NS};
use crate::xml::{self, Element};

/// Reads all paragraph and character styles. The built-in styles the ribbon offers are
/// always present; the writer adds them to the file once they are used.
pub fn read_styles(part: Option<&Element>, fonts: &ThemeFonts) -> Vec<Style> {
    let defaults = read_defaults(part, fonts);
    let raw: Vec<&Element> = part
        .into_iter()
        .flat_map(Element::elements)
        .filter(|e| e.name == "w:style")
        .collect();

    let mut styles: Vec<Style> = raw
        .iter()
        .filter_map(|e| read_style(e, &raw, &defaults, fonts))
        .collect();

    if !styles
        .iter()
        .any(|s| s.is_default && s.kind == StyleKind::Paragraph)
    {
        styles.push(Style {
            id: free_id(&styles, "Normal"),
            name: "Normal".into(),
            kind: StyleKind::Paragraph,
            is_default: true,
            paragraph: defaults.0.clone(),
            run: defaults.1.clone(),
        });
    }
    for (id, name, props) in BUILTIN_STYLES {
        if find_builtin(&styles, name).is_some() {
            continue;
        }
        let id = free_id(&styles, id);
        let snippet = format!(
            r#"<w:styles xmlns:w="{W_NS}">{}</w:styles>"#,
            style_xml(&id, name, props, "")
        );
        let root = xml::parse(&snippet).expect("built-in styles are well-formed");
        let base = styles
            .iter()
            .find(|s| s.is_default && s.kind == StyleKind::Paragraph)
            .map(|s| (s.paragraph.clone(), s.run.clone()))
            .unwrap_or_default();
        let added = root
            .elements()
            .next()
            .and_then(|e| read_style(e, &[], &base, fonts));
        styles.extend(added);
    }
    styles
}

/// Finds a style by name. Word translates style ids but keeps these names in English.
fn find_builtin<'a>(styles: &'a [Style], name: &str) -> Option<&'a Style> {
    styles
        .iter()
        .find(|s| s.kind == StyleKind::Paragraph && s.name.eq_ignore_ascii_case(name))
}

fn free_id(styles: &[Style], wanted: &str) -> String {
    let mut id = wanted.to_string();
    while styles.iter().any(|s| s.id == id) {
        id.push_str("Bubu");
    }
    id
}

pub fn read_defaults(part: Option<&Element>, fonts: &ThemeFonts) -> (ParagraphProps, RunProps) {
    let defaults = part.and_then(|p| p.child("w:docDefaults"));
    let ppr = defaults
        .and_then(|d| d.child("w:pPrDefault"))
        .and_then(|d| d.child("w:pPr"));
    let rpr = defaults
        .and_then(|d| d.child("w:rPrDefault"))
        .and_then(|d| d.child("w:rPr"));
    let mut run = read_run_props(rpr, fonts);
    // Values Word falls back to when the file does not say.
    run.font.get_or_insert_with(|| "Times New Roman".into());
    run.size.get_or_insert(20);
    (read_paragraph_props(ppr, fonts), run)
}

fn read_style(
    e: &Element,
    all: &[&Element],
    defaults: &(ParagraphProps, RunProps),
    fonts: &ThemeFonts,
) -> Option<Style> {
    let kind = match e.attr("w:type") {
        None | Some("paragraph") => StyleKind::Paragraph,
        Some("character") => StyleKind::Character,
        _ => return None,
    };
    let id = e.attr("w:styleId")?.to_string();
    let mut paragraph = ParagraphProps::default();
    let mut run = RunProps::default();

    for style in base_chain(e, all) {
        paragraph.inherit(&read_paragraph_props(style.child("w:pPr"), fonts));
        run.inherit(&read_run_props(style.child("w:rPr"), fonts));
    }
    // Character styles apply on top of a paragraph, so they must not carry defaults.
    if kind == StyleKind::Paragraph {
        paragraph.inherit(&defaults.0);
        run.inherit(&defaults.1);
    }
    Some(Style {
        name: e.child_val("w:name").unwrap_or(&id).to_string(),
        id,
        kind,
        is_default: e.attr("w:default").is_some_and(|v| is_on(Some(v))),
        paragraph,
        run,
    })
}

/// A style and the styles it is based on. The length limit also stops circular chains.
pub fn base_chain<'a>(e: &'a Element, all: &[&'a Element]) -> Vec<&'a Element> {
    let mut chain = vec![e];
    while let Some(base) = chain.last().and_then(|s| s.child_val("w:basedOn")) {
        match all.iter().find(|s| s.attr("w:styleId") == Some(base)) {
            Some(style) if chain.len() < 32 => chain.push(style),
            _ => break,
        }
    }
    chain
}

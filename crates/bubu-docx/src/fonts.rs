//! The `w:rFonts` element, which names one font for each group of scripts.

use bubu_docx_model::RunProps;

use crate::reader::props::Theme;
use crate::schema_order::local_name;
use crate::template::W_NS;
use crate::xml::{self, escape_attr, Element};

/// Reads the fonts the model knows. What is left stays in `extra` as it is, such as a
/// font of the theme for Asian text, or the hint which font shared characters take.
pub fn read(e: &Element, theme: &Theme, props: &mut RunProps) {
    props.font = e
        .attr("w:asciiTheme")
        .and_then(|t| theme.resolve(t))
        .or_else(|| e.attr("w:ascii").map(str::to_string));
    // Which font of the theme it is depends on the language of the computer.
    if e.attr("w:eastAsiaTheme").is_none() {
        props.font_asian = e.attr("w:eastAsia").map(str::to_string);
    }
    let mut rest = e.clone();
    rest.attrs.retain(|(name, _)| !is_known(name, props));
    if !rest.attrs.is_empty() {
        props.extra.push(rest.to_xml());
    }
}

/// The whole element, or nothing if only the raw one in `extra` is left to write.
pub fn write(props: &RunProps) -> Option<String> {
    if props.font.is_none() && props.font_asian.is_none() {
        return None;
    }
    let mut out = String::from("<w:rFonts");
    let mut add = |name: &str, value: &str| {
        out.push_str(&format!(" {name}=\"{}\"", escape_attr(value)));
    };
    if let Some(font) = &props.font {
        add("w:ascii", font);
        add("w:hAnsi", font);
    }
    if let Some(font) = &props.font_asian {
        add("w:eastAsia", font);
    }
    if let Some(font) = &props.font {
        add("w:cs", font);
    }
    let raw = props.extra.iter().find(|x| local_name(x) == "rFonts");
    for (name, value) in raw.and_then(|x| parse(x)).into_iter().flat_map(|e| e.attrs) {
        if !is_known(&name, props) {
            add(&name, &value);
        }
    }
    out.push_str("/>");
    Some(out)
}

/// Whether a font of the model replaces this attribute.
fn is_known(name: &str, props: &RunProps) -> bool {
    match name {
        "w:ascii" | "w:asciiTheme" | "w:hAnsi" | "w:hAnsiTheme" | "w:cs" | "w:cstheme" => {
            props.font.is_some()
        }
        "w:eastAsia" | "w:eastAsiaTheme" => props.font_asian.is_some(),
        _ => false,
    }
}

fn parse(raw: &str) -> Option<Element> {
    let root = xml::parse(&format!(r#"<w:rPr xmlns:w="{W_NS}">{raw}</w:rPr>"#)).ok()?;
    let element = root.elements().next()?;
    Some(element.clone())
}

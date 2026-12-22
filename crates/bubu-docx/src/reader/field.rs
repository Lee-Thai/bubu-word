//! Page numbers. All other fields stay as they are.

use bubu_docx_model::Field;

use super::body::text_of;
use super::props::{read_run_props, ThemeFonts};
use crate::xml::{Element, Node};

/// Whether a field code gives the number of the page, or the number of pages.
fn is_page_number(code: &str) -> bool {
    let name = code.split_whitespace().next().unwrap_or_default();
    name.eq_ignore_ascii_case("PAGE") || name.eq_ignore_ascii_case("NUMPAGES")
}

/// Reads `w:fldSimple`.
pub fn read_simple(e: &Element, fonts: &ThemeFonts) -> Option<Field> {
    let code = e.attr("w:instr").filter(|code| is_page_number(code))?;
    let mut field = Field {
        code: code.to_string(),
        ..Field::default()
    };
    let mut first = true;
    for child in e.elements() {
        match child.name.as_str() {
            "w:proofErr" => {}
            "w:r" => {
                if std::mem::take(&mut first) {
                    field.props = read_run_props(child.child("w:rPr"), fonts);
                }
                for part in child.elements() {
                    match part.name.as_str() {
                        "w:rPr" => {}
                        "w:t" => field.text.push_str(&text_of(part)),
                        _ => return None,
                    }
                }
            }
            _ => return None,
        }
    }
    Some(field)
}

/// Reads a field that is spread over several runs: its start, the code, a separator, the
/// result and its end. `nodes` starts with the first run. Also returns how many nodes
/// belong to the field.
pub fn read_complex(nodes: &[Node], fonts: &ThemeFonts) -> Option<(Field, usize)> {
    let mut field = Field::default();
    let mut started = false;
    let mut in_result = false;
    let mut has_props = false;
    for (index, node) in nodes.iter().enumerate() {
        let run = match node {
            Node::Element(e) if e.name == "w:r" => e,
            Node::Element(e) if e.name != "w:proofErr" => return None,
            _ => continue,
        };
        let mut ended = false;
        for part in run.elements() {
            if ended {
                return None;
            }
            match (part.name.as_str(), part.attr("w:fldCharType")) {
                ("w:rPr", _) => {}
                ("w:fldChar", Some("begin")) if !started => {
                    // Form fields and locked fields have settings of their own.
                    if !part.children.is_empty() || part.attr("w:fldLock").is_some() {
                        return None;
                    }
                    started = true;
                    field.props = read_run_props(run.child("w:rPr"), fonts);
                }
                ("w:instrText", _) if started && !in_result => field.code.push_str(&raw_text(part)),
                ("w:fldChar", Some("separate")) if started && !in_result => in_result = true,
                ("w:fldChar", Some("end")) if started => ended = true,
                ("w:t", _) if in_result => {
                    if !std::mem::replace(&mut has_props, true) {
                        field.props = read_run_props(run.child("w:rPr"), fonts);
                    }
                    field.text.push_str(&text_of(part));
                }
                _ => return None,
            }
        }
        if ended {
            return is_page_number(&field.code).then_some((field, index + 1));
        }
        if !started {
            return None;
        }
    }
    None
}

pub fn raw_text(e: &Element) -> String {
    let texts = e.children.iter().filter_map(|n| match n {
        Node::Text(t) => Some(t.as_str()),
        _ => None,
    });
    texts.collect()
}

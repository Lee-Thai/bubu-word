//! List definitions.

use bubu_docx_model::{NumberingDef, NumberingLevel};

use super::props::{int, read_paragraph_props, ThemeFonts};
use crate::xml::Element;

pub fn read_numbering(part: Option<&Element>) -> Vec<NumberingDef> {
    let Some(part) = part else { return vec![] };
    part.elements()
        .filter(|e| e.name == "w:num")
        .filter_map(|num| read_num(num, part))
        .collect()
}

fn read_num(num: &Element, part: &Element) -> Option<NumberingDef> {
    let num_id = num.attr("w:numId")?.parse().ok()?;
    let abstract_id = num.child_val("w:abstractNumId")?;
    let definition = part
        .elements()
        .find(|e| e.name == "w:abstractNum" && e.attr("w:abstractNumId") == Some(abstract_id))?;

    let mut levels: Vec<NumberingLevel> = definition
        .elements()
        .filter(|e| e.name == "w:lvl")
        .map(read_level)
        .collect();
    let mut restart = false;
    for over in num.elements().filter(|e| e.name == "w:lvlOverride") {
        let index = int(over.attr("w:ilvl")).unwrap_or(0) as usize;
        let Some(level) = levels.get_mut(index) else {
            continue;
        };
        if let Some(replacement) = over.child("w:lvl") {
            *level = read_level(replacement);
        }
        if let Some(start) = int(over.child_val("w:startOverride")) {
            level.start = start.max(0) as u32;
            restart = true;
        }
    }
    Some(NumberingDef {
        num_id,
        abstract_id: abstract_id.parse().ok()?,
        restart,
        levels,
        added: false,
    })
}

fn read_level(level: &Element) -> NumberingLevel {
    let props = read_paragraph_props(level.child("w:pPr"), &ThemeFonts::default());
    let format = level.child_val("w:numFmt").unwrap_or("decimal").to_string();
    let text = level.child_val("w:lvlText").unwrap_or("");
    NumberingLevel {
        text: if format == "bullet" {
            text.chars().map(readable_bullet).collect()
        } else {
            text.to_string()
        },
        format,
        start: int(level.child_val("w:start")).unwrap_or(1).max(0) as u32,
        indent_left: props.indent_left.unwrap_or(0),
        indent_first: props.indent_first.unwrap_or(0),
    }
}

/// Maps characters of the Symbol and Wingdings fonts to ones every font has.
fn readable_bullet(c: char) -> char {
    match c {
        '\u{f0a7}' => '▪',
        '\u{f0d8}' => '➢',
        '\u{f0fc}' => '✓',
        '\u{f0b7}' | '\u{e000}'..='\u{f8ff}' => '•',
        'o' => '○',
        other => other,
    }
}

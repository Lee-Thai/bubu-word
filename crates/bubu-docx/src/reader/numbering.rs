//! List definitions.

use bubu_docx_model::{Align, NumberSuffix, NumberingDef, NumberingLevel, TabAlign, TabStop};

use super::props::{int, read_paragraph_props, read_run_props, Theme};
use crate::xml::Element;

pub fn read_numbering(part: Option<&Element>, theme: &Theme) -> Vec<NumberingDef> {
    let Some(part) = part else { return vec![] };
    part.elements()
        .filter(|e| e.name == "w:num")
        .filter_map(|num| read_num(num, part, theme))
        .collect()
}

fn read_num(num: &Element, part: &Element, theme: &Theme) -> Option<NumberingDef> {
    let num_id = num.attr("w:numId")?.parse().ok()?;
    let abstract_id = num.child_val("w:abstractNumId")?;
    let definition = part
        .elements()
        .find(|e| e.name == "w:abstractNum" && e.attr("w:abstractNumId") == Some(abstract_id))?;

    let mut levels: Vec<NumberingLevel> = definition
        .elements()
        .filter(|e| e.name == "w:lvl")
        .map(|level| read_level(level, theme))
        .collect();
    let mut restart = false;
    for over in num.elements().filter(|e| e.name == "w:lvlOverride") {
        let index = int(over.attr("w:ilvl")).unwrap_or(0) as usize;
        let Some(level) = levels.get_mut(index) else {
            continue;
        };
        if let Some(replacement) = over.child("w:lvl") {
            *level = read_level(replacement, theme);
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

fn read_level(level: &Element, theme: &Theme) -> NumberingLevel {
    let ppr = level.child("w:pPr");
    let props = read_paragraph_props(ppr, theme);
    let mut run = read_run_props(level.child("w:rPr"), theme);
    run.extra.clear();
    let format = level.child_val("w:numFmt").unwrap_or("decimal").to_string();
    let text = level.child_val("w:lvlText").unwrap_or("");
    if format == "bullet" {
        // The fonts of bullets do not have the characters they are replaced with.
        run.font = None;
        run.font_asian = None;
    }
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
        suffix: match level.child_val("w:suff") {
            Some("space") => NumberSuffix::Space,
            Some("nothing") => NumberSuffix::Nothing,
            _ => NumberSuffix::Tab,
        },
        align: match level.child_val("w:lvlJc") {
            Some("center") => Some(Align::Center),
            Some("right" | "end") => Some(Align::Right),
            _ => None,
        },
        tabs: ppr
            .and_then(|p| p.child("w:tabs"))
            .map_or_else(Vec::new, read_tabs),
        run,
    }
}

/// Old files mark the stop after a number as `num`, which is a common stop by now.
fn read_tabs(tabs: &Element) -> Vec<TabStop> {
    let stops = tabs.elements().filter(|e| e.val() != Some("clear"));
    stops
        .filter_map(|e| int(e.attr("w:pos")))
        .map(|pos| TabStop {
            pos,
            align: TabAlign::Left,
            leader: None,
        })
        .collect()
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

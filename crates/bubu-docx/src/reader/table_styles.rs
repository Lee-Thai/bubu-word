//! Table styles with inheritance resolved. Formatting for single rows or columns, such as
//! a colored header row, is not read.

use bubu_docx_model::{Borders, CellMargins, ParagraphProps, RunProps, TableStyle};

use super::props::{read_paragraph_props, read_run_props, ThemeFonts};
use super::styles::{base_chain, read_defaults};
use super::table::{is_default, read_borders, read_margins};
use crate::template::{table_grid_xml, TABLE_GRID, W_NS};
use crate::xml::{self, Element};

/// Space beside the text that Word uses when no style says otherwise.
const SIDE_MARGIN: u32 = 108;

/// Reads all table styles. `Table Grid` is always present; the writer adds it when used.
pub fn read_table_styles(part: Option<&Element>, fonts: &ThemeFonts) -> Vec<TableStyle> {
    let raw: Vec<&Element> = part
        .into_iter()
        .flat_map(Element::elements)
        .filter(|e| e.name == "w:style")
        .collect();
    // What the default paragraph style sets itself goes before the table style, and that
    // goes before the document defaults.
    let mut own = (ParagraphProps::default(), RunProps::default());
    let default_paragraph = raw
        .iter()
        .find(|e| matches!(e.attr("w:type"), None | Some("paragraph")) && is_default(e));
    for style in default_paragraph
        .map(|e| base_chain(e, &raw))
        .unwrap_or_default()
    {
        own.0
            .inherit(&read_paragraph_props(style.child("w:pPr"), fonts));
        own.1.inherit(&read_run_props(style.child("w:rPr"), fonts));
    }
    let defaults = read_defaults(part, fonts);

    let read = |e: &Element, all: &[&Element]| -> Option<TableStyle> {
        let id = e.attr("w:styleId")?.to_string();
        let mut style = TableStyle {
            name: e.child_val("w:name").unwrap_or(&id).to_string(),
            id,
            is_default: is_default(e),
            borders: Borders::default(),
            cell_margins: CellMargins::default(),
            paragraph: own.0.clone(),
            run: own.1.clone(),
        };
        for e in base_chain(e, all) {
            let props = e.child("w:tblPr");
            if let Some(borders) = props.and_then(|p| p.child("w:tblBorders")) {
                style.borders.inherit(&read_borders(borders));
            }
            if let Some(margins) = props.and_then(|p| p.child("w:tblCellMar")) {
                style.cell_margins.inherit(&read_margins(margins));
            }
            style
                .paragraph
                .inherit(&read_paragraph_props(e.child("w:pPr"), fonts));
            style.run.inherit(&read_run_props(e.child("w:rPr"), fonts));
        }
        style.cell_margins.inherit(&CellMargins {
            top: Some(0),
            left: Some(SIDE_MARGIN),
            bottom: Some(0),
            right: Some(SIDE_MARGIN),
        });
        style.paragraph.inherit(&defaults.0);
        style.run.inherit(&defaults.1);
        Some(style)
    };

    let mut styles: Vec<TableStyle> = raw
        .iter()
        .filter(|e| e.attr("w:type") == Some("table"))
        .filter_map(|e| read(e, &raw))
        .collect();
    if !styles
        .iter()
        .any(|s| s.name.eq_ignore_ascii_case(TABLE_GRID))
    {
        let mut id = "TableGrid".to_string();
        while raw.iter().any(|e| e.attr("w:styleId") == Some(&id)) {
            id.push_str("Bubu");
        }
        let snippet = format!(
            r#"<w:styles xmlns:w="{W_NS}">{}</w:styles>"#,
            table_grid_xml(&id)
        );
        let root = xml::parse(&snippet).expect("the built-in style is well-formed");
        let added = root.elements().next().and_then(|e| read(e, &[]));
        styles.extend(added);
    }
    styles
}

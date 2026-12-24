//! Tables. Those the model cannot hold are left to the caller, which keeps the raw XML.

use std::collections::HashMap;

use bubu_docx_model::{
    Align, Block, Border, Borders, CellAlign, CellMargins, CellProps, Inline, OpaqueInline,
    OpaqueKind, Paragraph, RowHeight, Table, TableCell, TableProps, TableRow,
};

use super::body::{collect_text, is_marker, read_blocks};
use super::props::{hex_color, int, is_on, positive};
use super::Context;
use crate::xml::Element;

/// Word allows 63 columns. The limit keeps hostile files from asking for huge tables.
const MAX_COLUMNS: u32 = 256;
/// Width of a column when the file gives none, in twips.
const FALLBACK_WIDTH: u32 = 1440;
/// The widest page Word allows, 22 inches.
const MAX_WIDTH: u32 = 31680;

/// A cell that following rows may continue.
struct Open {
    row: usize,
    cell: usize,
    span: u32,
}

/// Returns nothing for tables with uneven rows, tracked rows or other rare structure.
pub fn read_table(e: &Element, context: &Context) -> Option<Table> {
    let mut rows: Vec<TableRow> = Vec::new();
    let mut open: HashMap<u32, Open> = HashMap::new();
    let mut fixed_widths: HashMap<u32, u32> = HashMap::new();
    let mut columns = None;
    // Bookmarks between cells move into the next paragraph.
    let mut markers: Vec<Inline> = Vec::new();

    for tr in e.elements() {
        match tr.name.as_str() {
            "w:tblPr" | "w:tblGrid" | "w:proofErr" => continue,
            "w:tr" => {}
            name if is_marker(name) && name != "w:del" && name != "w:moveFrom" => {
                markers.push(marker(tr));
                continue;
            }
            _ => return None,
        }
        let index = rows.len();
        let mut row = TableRow::default();
        let mut column = 0;
        for tc in tr.elements() {
            match tc.name.as_str() {
                "w:trPr" => read_row_props(tc, &mut row)?,
                "w:tblPrEx" => row.extra.push(tc.to_xml()),
                "w:proofErr" => {}
                "w:tc" => {
                    let (props, merge, width) = read_cell_props(tc.child("w:tcPr"))?;
                    let span = props.col_span;
                    if let (1, Some(width)) = (span, width) {
                        fixed_widths.entry(column).or_insert(width);
                    }
                    let continued = open.get(&column).filter(|_| merge == Merge::Continue);
                    if let Some(first) = continued {
                        // Text hidden in a merged cell has no place in the model.
                        if first.span != span || !collect_text(tc).trim().is_empty() {
                            return None;
                        }
                        continue_cell(&mut rows[first.row].cells[first.cell], &props);
                    } else {
                        open.retain(|at, _| *at < column || *at >= column + span);
                        if merge != Merge::None {
                            let cell = row.cells.len();
                            open.insert(
                                column,
                                Open {
                                    row: index,
                                    cell,
                                    span,
                                },
                            );
                        }
                        let mut blocks = read_blocks(tc, context);
                        if !matches!(blocks.last(), Some(Block::Paragraph(_))) {
                            blocks.push(Block::Paragraph(Paragraph::default()));
                        }
                        if let Some(Block::Paragraph(p)) =
                            blocks.iter_mut().find(|b| matches!(b, Block::Paragraph(_)))
                        {
                            p.content.splice(0..0, markers.drain(..));
                        }
                        row.cells.push(TableCell { props, blocks });
                    }
                    column += span;
                }
                name if is_marker(name) && name != "w:del" && name != "w:moveFrom" => {
                    markers.push(marker(tc));
                }
                _ => return None,
            }
        }
        if column == 0 || column > MAX_COLUMNS || *columns.get_or_insert(column) != column {
            return None;
        }
        // A merge ends where a row does not continue it.
        open.retain(|_, o| {
            let cell = match rows.get(o.row) {
                Some(r) => &r.cells[o.cell],
                None => return true,
            };
            o.row + cell.props.row_span as usize == index + 1
        });
        rows.push(row);
    }
    let columns = columns?;
    let fallback = e
        .child("w:tblPr")
        .and_then(|p| p.child("w:tblW"))
        .and_then(read_width)
        .map_or(FALLBACK_WIDTH, |w| (w / columns).max(1));
    if !markers.is_empty() {
        let last = rows.iter_mut().flat_map(|r| &mut r.cells).next_back()?;
        if let Some(Block::Paragraph(p)) = last.blocks.last_mut() {
            p.content.append(&mut markers);
        }
    }
    Some(Table {
        props: read_table_props(e.child("w:tblPr")),
        grid: read_grid(e.child("w:tblGrid"), columns, &fixed_widths, fallback),
        rows,
    })
}

fn marker(e: &Element) -> Inline {
    Inline::Opaque(OpaqueInline {
        kind: OpaqueKind::Marker,
        xml: e.to_xml(),
        text: String::new(),
        drawing: None,
    })
}

/// The last cell of a vertical merge decides about the border below it.
fn continue_cell(cell: &mut TableCell, next: &CellProps) {
    cell.props.row_span += 1;
    let bottom = next.borders.as_ref().and_then(|b| b.bottom.clone());
    if bottom.is_some() || cell.props.borders.is_some() {
        let borders = cell.props.borders.get_or_insert_default();
        borders.bottom = bottom;
        if *borders == Borders::default() {
            cell.props.borders = None;
        }
    }
}

/// The grid holds the widths Word last used. Some producers only fill it with
/// placeholders, and Word then goes by the cells.
fn read_grid(
    grid: Option<&Element>,
    columns: u32,
    cells: &HashMap<u32, u32>,
    fallback: u32,
) -> Vec<u32> {
    let widths: Vec<u32> = grid
        .into_iter()
        .flat_map(Element::elements)
        .filter(|e| e.name == "w:gridCol")
        .map(|e| positive(e.attr("w:w")).unwrap_or(0).min(MAX_WIDTH))
        .collect();
    let of_grid = |i: u32| widths.get(i as usize).copied().filter(|w| *w > 0);
    let of_cells = |i: u32| cells.get(&i).copied();
    let total = |get: &dyn Fn(u32) -> Option<u32>| (0..columns).filter_map(get).sum::<u32>();
    let placeholder = total(&of_grid) * 2 < total(&of_cells);
    (0..columns)
        .map(|i| {
            let (first, second) = if placeholder {
                (of_cells(i), of_grid(i))
            } else {
                (of_grid(i), of_cells(i))
            };
            first.or(second).unwrap_or(fallback)
        })
        .collect()
}

fn read_table_props(e: Option<&Element>) -> TableProps {
    let mut props = TableProps::default();
    for e in e.into_iter().flat_map(Element::elements) {
        match e.name.as_str() {
            "w:tblStyle" => props.style = e.val().map(str::to_string),
            "w:jc" => {
                props.align = match e.val() {
                    Some("center") => Some(Align::Center),
                    Some("right" | "end") => Some(Align::Right),
                    _ => Some(Align::Left),
                }
            }
            "w:tblInd" if is_dxa(e) => props.indent = int(e.attr("w:w")),
            "w:tblW" if is_dxa(e) => {}
            "w:tblBorders" => props.borders = Some(read_borders(e)),
            "w:tblCellMar" => props.cell_margins = Some(read_margins(e)),
            _ => props.extra.push(e.to_xml()),
        }
    }
    props
}

fn is_dxa(e: &Element) -> bool {
    matches!(e.attr("w:type"), None | Some("dxa"))
}

/// A width above zero, in twips. Percentages and automatic widths give nothing.
fn read_width(e: &Element) -> Option<u32> {
    positive(e.attr("w:w"))
        .filter(|w| *w > 0 && is_dxa(e))
        .map(|w| w.min(MAX_WIDTH))
}

fn read_row_props(e: &Element, row: &mut TableRow) -> Option<()> {
    for e in e.elements() {
        match e.name.as_str() {
            "w:trHeight" => {
                row.height = positive(e.val()).map(|value| RowHeight {
                    value,
                    exact: e.attr("w:hRule") == Some("exact"),
                })
            }
            "w:tblHeader" => row.header = is_on(e.val()),
            "w:cantSplit" => row.cant_split = is_on(e.val()),
            // Rows that start or end inside the grid, and tracked rows.
            "w:gridBefore" | "w:gridAfter" if positive(e.val()) == Some(0) => {}
            "w:gridBefore" | "w:gridAfter" | "w:ins" | "w:del" => return None,
            "w:wBefore" | "w:wAfter" => {}
            _ => row.extra.push(e.to_xml()),
        }
    }
    Some(())
}

#[derive(PartialEq)]
enum Merge {
    None,
    Restart,
    Continue,
}

fn read_cell_props(e: Option<&Element>) -> Option<(CellProps, Merge, Option<u32>)> {
    let mut props = CellProps::default();
    let mut merge = Merge::None;
    let mut width = None;
    for e in e.into_iter().flat_map(Element::elements) {
        match e.name.as_str() {
            "w:tcW" => width = read_width(e),
            "w:gridSpan" => {
                props.col_span = positive(e.val()).unwrap_or(1).max(1);
                if props.col_span > MAX_COLUMNS {
                    return None;
                }
            }
            "w:vMerge" => {
                merge = match e.val() {
                    Some("restart") => Merge::Restart,
                    _ => Merge::Continue,
                }
            }
            "w:hMerge" | "w:cellIns" | "w:cellDel" | "w:cellMerge" => return None,
            "w:tcBorders" => props.borders = Some(read_borders(e)),
            // Patterns, such as `pct25`, mix two colors and stay as they are.
            "w:shd" if e.val() == Some("clear") && hex_color(e.attr("w:fill")).is_some() => {
                props.shading = hex_color(e.attr("w:fill"))
            }
            "w:tcMar" => props.margins = Some(read_margins(e)),
            "w:vAlign" => {
                props.v_align = match e.val() {
                    Some("center") => Some(CellAlign::Center),
                    Some("bottom") => Some(CellAlign::Bottom),
                    _ => Some(CellAlign::Top),
                }
            }
            _ => props.extra.push(e.to_xml()),
        }
    }
    Some((props, merge, width))
}

pub fn read_borders(e: &Element) -> Borders {
    let mut borders = Borders::default();
    for e in e.elements() {
        let border = Border {
            style: e.val().unwrap_or("nil").to_string(),
            size: positive(e.attr("w:sz")).unwrap_or(0),
            color: hex_color(e.attr("w:color")),
        };
        match e.name.as_str() {
            "w:top" => borders.top = Some(border),
            "w:left" | "w:start" => borders.left = Some(border),
            "w:bottom" => borders.bottom = Some(border),
            "w:right" | "w:end" => borders.right = Some(border),
            "w:insideH" => borders.inside_h = Some(border),
            "w:insideV" => borders.inside_v = Some(border),
            _ => borders.extra.push(e.to_xml()),
        }
    }
    borders
}

pub fn read_margins(e: &Element) -> CellMargins {
    let side = |names: [&str; 2]| {
        let e = names.iter().find_map(|n| e.child(n))?;
        positive(e.attr("w:w")).filter(|_| is_dxa(e))
    };
    CellMargins {
        top: side(["w:top", "w:top"]),
        left: side(["w:left", "w:start"]),
        bottom: side(["w:bottom", "w:bottom"]),
        right: side(["w:right", "w:end"]),
    }
}

/// Word lines up table text with the body text unless the file asks for layout rules of
/// Word 2013 or later.
pub fn tables_outdented(settings: Option<&Element>) -> bool {
    let mode = settings
        .and_then(|s| s.child("w:compat"))
        .into_iter()
        .flat_map(Element::elements)
        .find(|e| e.attr("w:name") == Some("compatibilityMode"))
        .and_then(|e| int(e.val()));
    mode.unwrap_or(12) < 15
}

/// Whether a table style is the default one.
pub fn is_default(style: &Element) -> bool {
    style.attr("w:default").is_some_and(|v| is_on(Some(v)))
}

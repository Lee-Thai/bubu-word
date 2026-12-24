use bubu_docx_model::{
    Align, Block, Border, Borders, CellAlign, CellMargins, CellProps, OpaqueKind, Table, TableCell,
    TableRow,
};

use super::body::write_blocks;
use super::Parts;
use crate::schema_order::{self, local_name};
use crate::xml::escape_attr;

/// A merged cell that reaches into the rows below.
struct Open<'a> {
    cell: &'a TableCell,
    rows_left: u32,
}

pub fn write_table(table: &Table, parts: &mut Parts, out: &mut String) {
    let columns = table.grid.len();
    if columns == 0 || table.rows.is_empty() {
        return;
    }
    out.push_str("<w:tbl><w:tblPr>");
    out.push_str(&table_props(table));
    out.push_str("</w:tblPr><w:tblGrid>");
    for width in &table.grid {
        out.push_str(&format!("<w:gridCol w:w=\"{width}\"/>"));
    }
    out.push_str("</w:tblGrid>");

    let mut open: Vec<Option<Open>> = (0..columns).map(|_| None).collect();
    for row in &table.rows {
        write_row_start(row, out);
        let mut cells = row.cells.iter();
        let mut column = 0;
        while column < columns {
            if let Some(Open { cell, rows_left }) = &mut open[column] {
                let cell = *cell;
                *rows_left -= 1;
                if *rows_left == 0 {
                    open[column] = None;
                }
                write_cell(cell, Some("continue"), &table.grid, column, parts, out);
                column += cell.props.col_span.max(1) as usize;
                continue;
            }
            let Some(cell) = cells.next() else { break };
            let merged = cell.props.row_span > 1;
            write_cell(
                cell,
                merged.then_some("restart"),
                &table.grid,
                column,
                parts,
                out,
            );
            if merged {
                let rows_left = cell.props.row_span - 1;
                open[column] = Some(Open { cell, rows_left });
            }
            column += cell.props.col_span.max(1) as usize;
        }
        out.push_str("</w:tr>");
    }
    out.push_str("</w:tbl>");
}

fn table_props(table: &Table) -> String {
    let p = &table.props;
    let mut known: Vec<(&str, String)> = Vec::new();
    if let Some(style) = &p.style {
        let xml = format!("<w:tblStyle w:val=\"{}\"/>", escape_attr(style));
        known.push(("tblStyle", xml));
    }
    if !p.extra.iter().any(|x| local_name(x) == "tblW") {
        let total: u64 = table.grid.iter().map(|w| u64::from(*w)).sum();
        known.push(("tblW", format!("<w:tblW w:w=\"{total}\" w:type=\"dxa\"/>")));
    }
    if let Some(align) = p.align {
        let value = match align {
            Align::Center => "center",
            Align::Right => "right",
            Align::Left | Align::Justify => "left",
        };
        known.push(("jc", format!("<w:jc w:val=\"{value}\"/>")));
    }
    if let Some(indent) = p.indent {
        let xml = format!("<w:tblInd w:w=\"{indent}\" w:type=\"dxa\"/>");
        known.push(("tblInd", xml));
    }
    if let Some(borders) = &p.borders {
        known.push(("tblBorders", write_borders("tblBorders", borders)));
    }
    if let Some(margins) = &p.cell_margins {
        known.push(("tblCellMar", write_margins("tblCellMar", margins)));
    }
    schema_order::merge(schema_order::TABLE, known, &p.extra)
}

fn write_row_start(row: &TableRow, out: &mut String) {
    out.push_str("<w:tr>");
    let (exceptions, mut props): (Vec<&String>, Vec<&String>) =
        row.extra.iter().partition(|x| local_name(x) == "tblPrEx");
    exceptions.iter().for_each(|x| out.push_str(x));
    let height = row.height.map(|h| {
        let rule = if h.exact { "exact" } else { "atLeast" };
        format!("<w:trHeight w:val=\"{}\" w:hRule=\"{rule}\"/>", h.value)
    });
    let cant_split = row.cant_split.then(|| "<w:cantSplit/>".to_string());
    let header = row.header.then(|| "<w:tblHeader/>".to_string());
    props.extend(cant_split.iter().chain(&height).chain(&header));
    if !props.is_empty() {
        out.push_str("<w:trPr>");
        props.iter().for_each(|x| out.push_str(x));
        out.push_str("</w:trPr>");
    }
}

fn write_cell(
    cell: &TableCell,
    merge: Option<&str>,
    grid: &[u32],
    column: usize,
    parts: &mut Parts,
    out: &mut String,
) {
    out.push_str("<w:tc><w:tcPr>");
    out.push_str(&cell_props(&cell.props, merge, grid, column));
    out.push_str("</w:tcPr>");
    if merge == Some("continue") {
        out.push_str("<w:p/>");
    } else {
        // A section cannot end in a table.
        let is_break = |b: &&Block| matches!(b, Block::Opaque(o) if o.kind == OpaqueKind::Section);
        let blocks: Vec<Block> = cell
            .blocks
            .iter()
            .filter(|b| !is_break(b))
            .cloned()
            .collect();
        out.push_str(&write_blocks(&blocks, parts));
        // Word calls a file broken when a cell does not end with a paragraph.
        if !matches!(cell.blocks.last(), Some(Block::Paragraph(_))) {
            out.push_str("<w:p/>");
        }
    }
    out.push_str("</w:tc>");
}

fn cell_props(p: &CellProps, merge: Option<&str>, grid: &[u32], column: usize) -> String {
    let span = p.col_span.max(1) as usize;
    let columns = grid.iter().skip(column).take(span);
    let width: u64 = columns.map(|w| u64::from(*w)).sum();
    let mut known = vec![("tcW", format!("<w:tcW w:w=\"{width}\" w:type=\"dxa\"/>"))];
    if span > 1 {
        known.push(("gridSpan", format!("<w:gridSpan w:val=\"{span}\"/>")));
    }
    if let Some(merge) = merge {
        known.push(("vMerge", format!("<w:vMerge w:val=\"{merge}\"/>")));
    }
    if let Some(borders) = &p.borders {
        known.push(("tcBorders", write_borders("tcBorders", borders)));
    }
    if let Some(fill) = &p.shading {
        let fill = escape_attr(fill);
        let xml = format!("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"{fill}\"/>");
        known.push(("shd", xml));
    }
    if let Some(margins) = &p.margins {
        known.push(("tcMar", write_margins("tcMar", margins)));
    }
    if let Some(align) = p.v_align {
        let value = match align {
            CellAlign::Top => "top",
            CellAlign::Center => "center",
            CellAlign::Bottom => "bottom",
        };
        known.push(("vAlign", format!("<w:vAlign w:val=\"{value}\"/>")));
    }
    schema_order::merge(schema_order::CELL, known, &p.extra)
}

fn write_borders(name: &str, b: &Borders) -> String {
    let side = |name: &str, border: &Option<Border>| match border {
        Some(b) => format!(
            "<w:{name} w:val=\"{}\" w:sz=\"{}\" w:space=\"0\" w:color=\"{}\"/>",
            escape_attr(&b.style),
            b.size,
            escape_attr(b.color.as_deref().unwrap_or("auto")),
        ),
        None => String::new(),
    };
    format!(
        "<w:{name}>{}{}{}{}{}{}{}</w:{name}>",
        side("top", &b.top),
        side("left", &b.left),
        side("bottom", &b.bottom),
        side("right", &b.right),
        side("insideH", &b.inside_h),
        side("insideV", &b.inside_v),
        b.extra.concat(),
    )
}

fn write_margins(name: &str, m: &CellMargins) -> String {
    let side = |name: &str, width: Option<u32>| {
        width.map_or(String::new(), |w| {
            format!("<w:{name} w:w=\"{w}\" w:type=\"dxa\"/>")
        })
    };
    format!(
        "<w:{name}>{}{}{}{}</w:{name}>",
        side("top", m.top),
        side("left", m.left),
        side("bottom", m.bottom),
        side("right", m.right),
    )
}

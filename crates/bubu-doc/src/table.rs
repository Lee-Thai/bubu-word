//! Writes tables. The file only knows rows, each with cells of any width, so the columns
//! have to be found first.

use crate::look::Line;
use crate::table_row::{Cell, Lines, Row};

/// Edges this close to each other are one, in twips.
const NEAR: i32 = 20;
/// Rows start and end together unless they differ by more.
const NEAR_SIDE: i32 = 120;
/// Order of the sides in the file.
const SIDES: [&str; 4] = ["top", "left", "bottom", "right"];

/// A row with the content of its cells.
pub struct Filled {
    pub row: Row,
    pub cells: Vec<String>,
}

pub fn to_xml(rows: &[Filled]) -> String {
    let edges = find_edges(rows);
    let first = &rows[0].row;
    let grid: String = edges
        .windows(2)
        .map(|w| format!(r#"<w:gridCol w:w="{}"/>"#, w[1] - w[0]))
        .collect();
    let mut xml = format!(
        "<w:tbl>{}<w:tblGrid>{grid}</w:tblGrid>",
        table_props(first, &edges)
    );
    for (index, filled) in rows.iter().enumerate() {
        let place = (index == 0, index + 1 == rows.len());
        xml.push_str(&row_xml(filled, first, &edges, place));
    }
    xml.push_str("</w:tbl>");
    xml
}

/// All edges of all rows, without those that only differ by rounding.
fn find_edges(rows: &[Filled]) -> Vec<i32> {
    let with = |near: i32| {
        let mut all: Vec<i32> = rows.iter().flat_map(|r| r.row.edges.clone()).collect();
        all.sort_unstable();
        let mut edges: Vec<i32> = Vec::new();
        for edge in all {
            if edges.last().is_none_or(|last| edge - last > near) {
                edges.push(edge);
            }
        }
        // A row that stands out a little does not make a column.
        if near > 0 {
            while edges.len() > 2 && edges[1] - edges[0] <= NEAR_SIDE && no_cell(rows, &edges, 0) {
                edges.remove(1);
            }
            while edges.len() > 2 {
                let last = edges.len() - 1;
                let narrow = edges[last] - edges[last - 1] <= NEAR_SIDE;
                if !narrow || !no_cell(rows, &edges, last - 1) {
                    break;
                }
                edges.remove(last - 1);
            }
        }
        edges
    };
    let edges = with(NEAR);
    let fits = |edges: &[i32]| {
        rows.iter().all(|r| {
            let places: Vec<usize> = r.row.edges.iter().map(|e| nearest(edges, *e)).collect();
            places.windows(2).all(|w| w[0] < w[1])
        })
    };
    if fits(&edges) {
        edges
    } else {
        with(0)
    }
}

/// Whether no row has a cell of its own between an edge and the next.
fn no_cell(rows: &[Filled], edges: &[i32], index: usize) -> bool {
    let (left, right) = (edges[index], edges[index + 1]);
    let inside = |w: &[i32]| w[0] >= left - NEAR && w[1] <= right + NEAR;
    !rows.iter().any(|r| r.row.edges.windows(2).any(inside))
}

fn nearest(edges: &[i32], edge: i32) -> usize {
    let distance = |i: &usize| (edges[*i] - edge).abs();
    (0..edges.len()).min_by_key(distance).unwrap_or(0)
}

fn table_props(row: &Row, edges: &[i32]) -> String {
    let mut xml = String::from("<w:tblPr>");
    if !row.place.is_empty() {
        let attrs = row.place.iter().map(|(k, v)| format!(" {k}=\"{v}\""));
        xml.push_str(&format!("<w:tblpPr{}/>", attrs.collect::<String>()));
    }
    if row.right_to_left {
        xml.push_str("<w:bidiVisual/>");
    }
    let (start, end) = (edges[0], edges[edges.len() - 1]);
    xml.push_str(&format!(r#"<w:tblW w:w="{}" w:type="dxa"/>"#, end - start));
    let padding: [i32; 4] = std::array::from_fn(|side| match row.padding[side] {
        Some(width) => i32::from(width),
        None if side % 2 == 1 => row.gap.max(0),
        None => 0,
    });
    match row.align {
        1 => xml.push_str(r#"<w:jc w:val="center"/>"#),
        2 => xml.push_str(r#"<w:jc w:val="right"/>"#),
        // Measured to the text of the first cell instead of its edge.
        _ => xml.push_str(&format!(
            r#"<w:tblInd w:w="{}" w:type="dxa"/>"#,
            start + padding[1]
        )),
    }
    let lines: String = ["top", "left", "bottom", "right", "insideH", "insideV"]
        .iter()
        .zip(&row.lines)
        .filter_map(|(name, line)| Some(line.as_ref()?.to_xml(&format!("w:{name}"))))
        .collect();
    if !lines.is_empty() {
        xml.push_str(&format!("<w:tblBorders>{lines}</w:tblBorders>"));
    }
    if row.fixed {
        xml.push_str(r#"<w:tblLayout w:type="fixed"/>"#);
    }
    xml.push_str("<w:tblCellMar>");
    for (name, width) in SIDES.iter().zip(padding) {
        xml.push_str(&format!(r#"<w:{name} w:w="{width}" w:type="dxa"/>"#));
    }
    xml.push_str("</w:tblCellMar></w:tblPr>");
    xml
}

/// `place` tells whether the row is the first and whether it is the last.
fn row_xml(filled: &Filled, first: &Row, edges: &[i32], place: (bool, bool)) -> String {
    let row = &filled.row;
    let at: Vec<usize> = row.edges.iter().map(|e| nearest(edges, *e)).collect();
    let mut props = String::new();
    let (before, after) = (at[0], edges.len() - 1 - at[at.len() - 1]);
    if before > 0 {
        props.push_str(&format!(r#"<w:gridBefore w:val="{before}"/>"#));
    }
    if after > 0 {
        props.push_str(&format!(r#"<w:gridAfter w:val="{after}"/>"#));
    }
    if row.whole {
        props.push_str("<w:cantSplit/>");
    }
    if row.height != 0 {
        let rule = if row.height < 0 { "exact" } else { "atLeast" };
        props.push_str(&format!(
            r#"<w:trHeight w:val="{}" w:hRule="{rule}"/>"#,
            row.height.abs()
        ));
    }
    if row.header {
        props.push_str("<w:tblHeader/>");
    }
    let mut xml = format!("<w:tr><w:trPr>{props}</w:trPr>");
    let mut index = 0;
    while index < row.cells.len() {
        let cell = &row.cells[index];
        let mut next = index + 1;
        let mut lines = cell.lines.clone();
        while next < row.cells.len() && row.cells[next].merged {
            lines[3].clone_from(&row.cells[next].lines[3]);
            next += 1;
        }
        if row.lines != first.lines {
            let sides = (place.0, index == 0, place.1, next == row.cells.len());
            fill_lines(&mut lines, &row.lines, sides);
        }
        // Text can hide in cells that were merged later.
        let mut content = filled.cells.get(index).cloned().unwrap_or_default();
        for hidden in filled.cells.get(index + 1..next).unwrap_or_default() {
            if hidden.contains("<w:t") {
                content.push_str(hidden);
            }
        }
        if !content.ends_with("</w:p>") {
            content.push_str("<w:p/>");
        }
        let (width, span) = (row.edges[next] - row.edges[index], at[next] - at[index]);
        xml.push_str(&format!(
            "<w:tc>{}{content}</w:tc>",
            cell_props(cell, &lines, width, span)
        ));
        index = next;
    }
    xml.push_str("</w:tr>");
    xml
}

/// Rows can have borders of their own, which only their cells can show in a .docx file.
fn fill_lines(lines: &mut Lines<4>, own: &Lines<6>, outer: (bool, bool, bool, bool)) {
    let pick = |is_outer: bool, side: usize, between: usize| {
        let line = &own[if is_outer { side } else { between }];
        Some(line.clone().unwrap_or_else(Line::none))
    };
    let (top, left, bottom, right) = outer;
    let own = [
        pick(top, 0, 4),
        pick(left, 1, 5),
        pick(bottom, 2, 4),
        pick(right, 3, 5),
    ];
    for (line, own) in lines.iter_mut().zip(own) {
        if line.is_none() {
            *line = own;
        }
    }
}

fn cell_props(cell: &Cell, lines: &Lines<4>, width: i32, span: usize) -> String {
    let mut xml = format!(r#"<w:tcPr><w:tcW w:w="{width}" w:type="dxa"/>"#);
    if span > 1 {
        xml.push_str(&format!(r#"<w:gridSpan w:val="{span}"/>"#));
    }
    if cell.starts_down {
        xml.push_str(r#"<w:vMerge w:val="restart"/>"#);
    } else if cell.continues_down {
        xml.push_str("<w:vMerge/>");
    }
    let borders: String = SIDES
        .iter()
        .zip(lines)
        .filter_map(|(name, line)| Some(line.as_ref()?.to_xml(&format!("w:{name}"))))
        .collect();
    if !borders.is_empty() {
        xml.push_str(&format!("<w:tcBorders>{borders}</w:tcBorders>"));
    }
    if let Some(shade) = cell.shade.as_ref().filter(|s| !s.is_clear()) {
        let attrs = shade.attrs();
        let attrs: String = attrs.iter().map(|(k, v)| format!(" {k}=\"{v}\"")).collect();
        xml.push_str(&format!("<w:shd{attrs}/>"));
    }
    if cell.no_wrap {
        xml.push_str("<w:noWrap/>");
    }
    if cell.padding.iter().any(Option::is_some) {
        let sides = SIDES.iter().zip(cell.padding);
        let sides = sides.filter_map(|(name, width)| {
            Some(format!(r#"<w:{name} w:w="{}" w:type="dxa"/>"#, width?))
        });
        xml.push_str(&format!("<w:tcMar>{}</w:tcMar>", sides.collect::<String>()));
    }
    match cell.flow {
        3 => xml.push_str(r#"<w:textDirection w:val="btLr"/>"#),
        1 | 5 => xml.push_str(r#"<w:textDirection w:val="tbRl"/>"#),
        _ => {}
    }
    match cell.align {
        1 => xml.push_str(r#"<w:vAlign w:val="center"/>"#),
        2 => xml.push_str(r#"<w:vAlign w:val="bottom"/>"#),
        _ => {}
    }
    xml.push_str("</w:tcPr>");
    xml
}

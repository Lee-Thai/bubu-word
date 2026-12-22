mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{
    Align, Block, CellAlign, Document, OpaqueKind, RowHeight, Table, TableCell, TableProps,
    TableRow,
};
use common::{body, build, part, Parts};

const CELLS: &str = r#"<w:p/><w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="6000" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders><w:top w:val="nil"/><w:insideV w:val="single" w:sz="8" w:space="0" w:color="FF0000"/></w:tblBorders><w:tblLook w:val="04A0"/></w:tblPr><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="2000"/><w:gridCol w:w="3000"/></w:tblGrid>
<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="500" w:hRule="exact"/><w:tblHeader/></w:trPr><w:tc><w:tcPr><w:tcW w:w="1000" w:type="dxa"/><w:vMerge w:val="restart"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:r><w:t>STT</w:t></w:r></w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="5000" w:type="dxa"/><w:gridSpan w:val="2"/><w:shd w:val="clear" w:color="auto" w:fill="d9e2f3"/></w:tcPr><w:p><w:r><w:t>Nội dung</w:t></w:r></w:p></w:tc></w:tr>
<w:tr><w:tc><w:tcPr><w:tcW w:w="1000" w:type="dxa"/><w:vMerge/></w:tcPr><w:p/></w:tc><w:tc><w:p><w:r><w:t>Số lượng</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Giá</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p/>"#;

fn table(doc: &Document) -> &Table {
    let found = doc.blocks.iter().find_map(|b| match b {
        Block::Table(t) => Some(t),
        _ => None,
    });
    found.expect("an editable table")
}

fn is_kept_raw(xml: &str) -> bool {
    let doc = read_docx_bytes(&body(xml)).unwrap();
    matches!(&doc.blocks[0], Block::Opaque(o) if o.kind == OpaqueKind::Table)
}

#[test]
fn reads_merged_cells_borders_and_shading() {
    let doc = read_docx_bytes(&body(CELLS)).unwrap();
    let t = table(&doc);
    assert_eq!(t.grid, [1000, 2000, 3000]);
    assert_eq!(t.props.align, Some(Align::Center));
    let borders = t.props.borders.as_ref().unwrap();
    assert_eq!(borders.top.as_ref().unwrap().style, "nil");
    assert_eq!(
        borders.inside_v.as_ref().unwrap().color.as_deref(),
        Some("FF0000")
    );
    assert_eq!(t.props.extra, [r#"<w:tblLook w:val="04A0"/>"#]);

    let height = RowHeight {
        value: 500,
        exact: true,
    };
    assert_eq!(t.rows[0].height, Some(height));
    assert!(t.rows[0].header && t.rows[0].cant_split);
    assert!(!t.rows[1].header && !t.rows[1].cant_split);
    assert!(t.rows[0].extra.is_empty());
    let spans: Vec<Vec<_>> = t
        .rows
        .iter()
        .map(|r| {
            let cells = r.cells.iter();
            cells
                .map(|c| (c.props.col_span, c.props.row_span))
                .collect()
        })
        .collect();
    assert_eq!(spans, [vec![(1, 2), (2, 1)], vec![(1, 1), (1, 1)]]);
    assert_eq!(t.rows[0].cells[0].props.v_align, Some(CellAlign::Center));
    assert_eq!(t.rows[0].cells[1].props.shading.as_deref(), Some("D9E2F3"));
}

#[test]
fn round_trip_keeps_tables_equal() {
    let base = body(CELLS);
    let doc = read_docx_bytes(&base).unwrap();
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert!(xml.contains(
        r#"<w:tcPr><w:tcW w:w="1000" w:type="dxa"/><w:vMerge w:val="restart"/><w:vAlign w:val="center"/></w:tcPr>"#
    ));
    assert!(xml.contains(r#"<w:vMerge w:val="continue"/>"#));
    assert!(xml.contains(
        r#"<w:trPr><w:cantSplit/><w:trHeight w:val="500" w:hRule="exact"/><w:tblHeader/></w:trPr>"#
    ));
    assert!(xml.contains(r#"<w:tcW w:w="5000" w:type="dxa"/><w:gridSpan w:val="2"/>"#));
    assert!(xml.contains(r#"<w:tblW w:w="6000" w:type="dxa"/>"#));
    assert_eq!(table(&read_docx_bytes(&saved).unwrap()), table(&doc));
}

#[test]
fn row_properties_can_be_turned_off() {
    let base = body(
        r#"<w:tbl><w:tr><w:trPr><w:cantSplit w:val="0"/><w:tblHeader w:val="false"/></w:trPr><w:tc><w:p/></w:tc></w:tr></w:tbl><w:p/>"#,
    );
    let doc = read_docx_bytes(&base).unwrap();
    assert!(!table(&doc).rows[0].header && !table(&doc).rows[0].cant_split);
    let xml = part(&write_docx_bytes(&doc, &base).unwrap(), "word/document.xml");
    assert!(!xml.contains("w:trPr"));
}

#[test]
fn keeps_rare_tables_unchanged() {
    let cell = r#"<w:tc><w:p><w:r><w:t>a</w:t></w:r></w:p></w:tc>"#;
    let row = |inside: &str| format!("<w:tr>{inside}</w:tr>");
    for rows in [
        // Uneven rows, shifted rows, tracked rows, rows inside a content control.
        row(cell) + &row(&format!("{cell}{cell}")),
        row(&format!(
            r#"<w:trPr><w:gridAfter w:val="1"/></w:trPr>{cell}"#
        )),
        row(&format!(
            r#"<w:trPr><w:del w:id="1" w:author="A"/></w:trPr>{cell}"#
        )),
        format!("<w:sdt><w:sdtContent>{}</w:sdtContent></w:sdt>", row(cell)),
        // Text that a merge hides.
        row(r#"<w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p/></w:tc>"#)
            + &row(
                r#"<w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p><w:r><w:t>ẩn</w:t></w:r></w:p></w:tc>"#,
            ),
        row(
            r#"<w:tc><w:tcPr><w:gridSpan w:val="4000000000"/></w:tcPr><w:p/></w:tc><w:tc><w:tcPr><w:gridSpan w:val="99999"/></w:tcPr><w:p/></w:tc>"#,
        ),
        String::new(),
    ] {
        let xml = format!("<w:tbl>{rows}</w:tbl>");
        assert!(is_kept_raw(&xml), "{xml}");
    }
}

#[test]
fn keeps_bookmarks_between_cells() {
    let base = body(
        r#"<w:tbl><w:tr><w:bookmarkStart w:id="1" w:name="b"/><w:tc><w:p/></w:tc></w:tr><w:bookmarkEnd w:id="1"/></w:tbl>"#,
    );
    let doc = read_docx_bytes(&base).unwrap();
    let xml = part(&write_docx_bytes(&doc, &base).unwrap(), "word/document.xml");
    assert!(xml.contains(
        r#"<w:p><w:bookmarkStart w:id="1" w:name="b"/><w:bookmarkEnd w:id="1"/></w:p></w:tc>"#
    ));
}

#[test]
fn takes_widths_from_cells_when_the_grid_is_a_placeholder() {
    let doc = read_docx_bytes(&body(
        r#"<w:tbl><w:tblGrid><w:gridCol w:w="100"/><w:gridCol w:w="100"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr><w:p/></w:tc><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr><w:p/></w:tc></w:tr></w:tbl>"#,
    ))
    .unwrap();
    assert_eq!(table(&doc).grid, [3000, 4000]);
}

#[test]
fn reads_table_styles_below_the_default_paragraph_style() {
    let doc = read_docx_bytes(&build(Parts {
        body: "<w:p/>",
        styles: Some(
            r#"<w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
            <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:jc w:val="both"/></w:pPr></w:style>
            <w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
            <w:style w:type="table" w:styleId="LiBang"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0"/><w:jc w:val="left"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/></w:tblBorders></w:tblPr></w:style>"#,
        ),
        ..Parts::default()
    }))
    .unwrap();
    assert_eq!(doc.table_styles.len(), 2, "the file has its own Table Grid");
    let grid = &doc.table_styles[1];
    assert_eq!(grid.cell_margins.left, Some(70));
    assert_eq!(grid.cell_margins.right, Some(0), "Word adds none by itself");
    assert_eq!(grid.borders.top.as_ref().unwrap().size, 4);
    assert_eq!(grid.paragraph.space_after, Some(0));
    assert_eq!(grid.paragraph.line.unwrap().value, 259);
    assert_eq!(grid.paragraph.align, Some(Align::Justify));
}

#[test]
fn a_new_table_brings_its_style_and_a_last_paragraph() {
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    assert!(!doc.tables_outdented);
    let new = Table {
        props: TableProps {
            style: Some(doc.table_styles[0].id.clone()),
            ..TableProps::default()
        },
        grid: vec![4513, 4513],
        rows: vec![TableRow {
            cells: vec![TableCell::default(), TableCell::default()],
            ..TableRow::default()
        }],
    };
    doc.blocks.insert(0, Block::Table(Box::new(new)));
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert!(part(&saved, "word/document.xml").contains("</w:tcPr><w:p/></w:tc>"));
    assert_eq!(
        part(&saved, "word/styles.xml")
            .matches(r#"w:val="Table Grid""#)
            .count(),
        1
    );
    let again = read_docx_bytes(&saved).unwrap();
    assert_eq!(again.table_styles, doc.table_styles);
}

#[test]
fn old_files_place_tables_in_the_margin() {
    let mode = |settings: Option<&str>| {
        let file = settings.map(|s| format!("<w:settings {}>{s}</w:settings>", common::NS));
        let parts = Parts {
            body: "<w:p/>",
            settings: file.as_deref(),
            ..Parts::default()
        };
        read_docx_bytes(&build(parts)).unwrap().tables_outdented
    };
    let compat = |v: u32| {
        format!(
            r#"<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="x" w:val="{v}"/></w:compat>"#
        )
    };
    assert!(mode(None));
    assert!(mode(Some(&compat(14))));
    assert!(!mode(Some(&compat(15))));
}

#[test]
fn nested_tables_are_editable_too() {
    let base = body(
        r#"<w:tbl><w:tr><w:tc><w:tbl><w:tr><w:tc><w:p><w:pPr><w:pStyle w:val="x"/></w:pPr></w:p></w:tc></w:tr></w:tbl><w:p/></w:tc></w:tr></w:tbl>"#,
    );
    let doc = read_docx_bytes(&base).unwrap();
    let mut tables = 0;
    doc.visit_tables(&mut |_| tables += 1);
    assert_eq!(tables, 2);
    let mut styles = vec![];
    doc.visit_paragraphs(&mut |p| styles.extend(p.props.style.clone()));
    assert_eq!(styles, ["x"]);
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert_eq!(read_docx_bytes(&saved).unwrap(), doc);
}

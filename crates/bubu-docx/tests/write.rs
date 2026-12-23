mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{
    Align, Block, Document, Inline, ListRef, NumberingDef, NumberingLevel, Paragraph,
    ParagraphProps, Run, RunProps,
};
use common::{body, build, paragraphs, part, Parts};

const RICH: &str = r#"<w:p><w:pPr><w:pStyle w:val="x"/><w:keepNext/><w:spacing w:before="120" w:line="360" w:lineRule="exact"/><w:ind w:left="720" w:hanging="360"/><w:jc w:val="both"/></w:pPr><w:bookmarkStart w:id="1" w:name="b"/><w:r><w:rPr><w:rFonts w:ascii="Arial"/><w:b/><w:i w:val="0"/><w:caps/><w:color w:val="FF0000"/><w:sz w:val="26"/><w:highlight w:val="yellow"/><w:u w:val="double"/></w:rPr><w:t xml:space="preserve"> Điều 1 &amp; &lt;2&gt;</w:t><w:tab/><w:br/><w:drawing><a/></w:drawing></w:r><w:bookmarkEnd w:id="1"/></w:p>
<w:tbl><w:tblPr><w:tblW w:w="5000"/></w:tblPr><w:tr><w:tc><w:p><w:r><w:t>STT</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:p><w:pPr><w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/></w:sectPr></w:pPr></w:p>
<w:p/><w:sectPr><w:headerReference w:type="default" r:id="rId5"/><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>"#;

#[test]
fn round_trip_keeps_the_document_equal() {
    let base = body(RICH);
    let first = read_docx_bytes(&base).unwrap();
    let saved = write_docx_bytes(&first, &base).unwrap();
    assert_eq!(read_docx_bytes(&saved).unwrap(), first);
}

#[test]
fn keeps_tables_sections_headers_and_other_files() {
    let base = build(Parts {
        body: RICH,
        files: &[("word/header1.xml", "<w:hdr>giữ nguyên</w:hdr>")],
        ..Parts::default()
    });
    let doc = read_docx_bytes(&base).unwrap();
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    for expected in [
        r#"<w:tblW w:w="5000" w:type="dxa"/>"#,
        r#"<w:headerReference w:type="default" r:id="rId5"/>"#,
        "<w:drawing><a/></w:drawing>",
        r#"w:orient="landscape""#,
        "<w:caps/>",
    ] {
        assert!(xml.contains(expected), "missing {expected}");
    }
    assert_eq!(xml.matches("<w:sectPr>").count(), 2);
    assert_eq!(
        part(&saved, "word/header1.xml"),
        "<w:hdr>giữ nguyên</w:hdr>"
    );
}

#[test]
fn writes_properties_in_schema_order() {
    let base = body(RICH);
    let saved = write_docx_bytes(&read_docx_bytes(&base).unwrap(), &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    let positions: Vec<usize> = [
        "<w:pStyle",
        "<w:keepNext",
        "<w:spacing",
        "<w:ind ",
        "<w:jc",
        "<w:rFonts",
        "<w:b/>",
        "<w:caps",
        "<w:color",
        "<w:sz ",
        "<w:highlight",
        "<w:u ",
    ]
    .iter()
    .map(|t| xml.find(t).unwrap_or_else(|| panic!("missing {t}")))
    .collect();
    assert!(positions.is_sorted(), "{positions:?}");
}

fn paragraph(text: &str, props: ParagraphProps) -> Block {
    Block::Paragraph(Paragraph {
        props,
        content: vec![Inline::Text(Run {
            text: text.into(),
            props: RunProps::default(),
            ..Run::default()
        })],
    })
}

fn new_list(num_id: u32) -> NumberingDef {
    NumberingDef {
        num_id,
        abstract_id: 1_000_000 + num_id,
        restart: false,
        added: true,
        levels: vec![NumberingLevel {
            format: "decimal".into(),
            text: "%1.".into(),
            start: 1,
            indent_left: 720,
            indent_first: -360,
            ..NumberingLevel::default()
        }],
    }
}

/// A file without any styles or numbering gains both parts when they are needed.
#[test]
fn adds_styles_and_lists_to_a_bare_file() {
    let base = body("<w:p/>");
    let mut doc = read_docx_bytes(&base).unwrap();
    let heading = doc
        .styles
        .iter()
        .find(|s| s.name == "heading 1")
        .unwrap()
        .id
        .clone();
    doc.blocks = vec![
        paragraph(
            "HỢP ĐỒNG",
            ParagraphProps {
                style: Some(heading.clone()),
                align: Some(Align::Center),
                ..Default::default()
            },
        ),
        paragraph(
            "Một",
            ParagraphProps {
                list: Some(ListRef {
                    num_id: 1,
                    level: 0,
                }),
                ..Default::default()
            },
        ),
    ];
    doc.numbering = vec![new_list(1), new_list(2)];
    let saved = write_docx_bytes(&doc, &base).unwrap();

    let again = read_docx_bytes(&saved).unwrap();
    assert_eq!(paragraphs(&again)[0].props.style, Some(heading));
    assert_eq!(again.numbering.len(), 1, "unused list is not written");
    assert_eq!(again.numbering[0].levels, doc.numbering[0].levels);
    assert!(part(&saved, "word/styles.xml").contains("heading 1"));
    assert!(part(&saved, "[Content_Types].xml").contains("/word/numbering.xml"));
}

#[test]
fn adds_lists_after_existing_ones() {
    let base = build(Parts {
        body: "<w:p/>",
        numbering: Some(
            r#"<w:abstractNum w:abstractNumId="4"/><w:num w:numId="9"><w:abstractNumId w:val="4"/></w:num><w:numIdMacAtCleanup w:val="1"/>"#,
        ),
        ..Parts::default()
    });
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![paragraph(
        "a",
        ParagraphProps {
            list: Some(ListRef {
                num_id: 10,
                level: 0,
            }),
            ..Default::default()
        },
    )];
    doc.numbering.push(new_list(10));
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/numbering.xml");
    let order: Vec<usize> = [
        r#"abstractNumId="5""#,
        r#"numId="9""#,
        r#"numId="10""#,
        "numIdMacAtCleanup",
    ]
    .iter()
    .map(|t| xml.find(t).unwrap())
    .collect();
    assert!(order.is_sorted());
}

#[test]
fn saves_a_new_document() {
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![paragraph("Đơn xin nghỉ phép", ParagraphProps::default())];
    let again = read_docx_bytes(&write_docx_bytes(&doc, &base).unwrap()).unwrap();
    assert_eq!(again, doc);
}

#[test]
fn refuses_to_write_broken_raw_xml() {
    let base = body("<w:p/>");
    let mut doc: Document = read_docx_bytes(&base).unwrap();
    let Block::Paragraph(p) = &mut doc.blocks[0] else {
        unreachable!()
    };
    p.props.extra.push("<w:broken>".into());
    assert!(write_docx_bytes(&doc, &base).is_err());
}

/// The paragraph mark sets the look of list numbers and empty lines.
#[test]
fn keeps_paragraph_mark_formatting() {
    let base = body(
        r#"<w:p><w:pPr><w:jc w:val="center"/><w:rPr><w:ins w:id="1" w:author="A"/><w:b/><w:sz w:val="28"/><w:lang w:val="vi-VN"/></w:rPr></w:pPr></w:p>"#,
    );
    let mut doc = read_docx_bytes(&base).unwrap();
    let mark = paragraphs(&doc)[0].props.mark.clone().unwrap();
    assert_eq!((mark.bold, mark.size), (Some(true), Some(28)));

    let Block::Paragraph(p) = &mut doc.blocks[0] else {
        panic!("expected a paragraph")
    };
    p.props.mark.as_mut().unwrap().size = Some(36);
    let xml = part(&write_docx_bytes(&doc, &base).unwrap(), "word/document.xml");
    assert!(
        xml.contains(
            r#"<w:rPr><w:ins w:id="1" w:author="A"/><w:b/><w:bCs/><w:sz w:val="36"/><w:szCs w:val="36"/><w:lang w:val="vi-VN"/></w:rPr></w:pPr>"#
        ),
        "{xml}"
    );
}

#[test]
fn writes_shading_in_place_of_the_old_one() {
    let base = body(
        r#"<w:p><w:r><w:rPr><w:u w:val="single"/><w:shd w:val="pct25" w:color="auto" w:fill="FFE599"/><w:vertAlign w:val="superscript"/></w:rPr><w:t>x</w:t></w:r></w:p>"#,
    );
    let mut doc = read_docx_bytes(&base).unwrap();
    let Block::Paragraph(p) = &mut doc.blocks[0] else {
        panic!("not a paragraph")
    };
    let Inline::Text(run) = &mut p.content[0] else {
        panic!("not text")
    };
    run.props.shading = Some("12AB34".into());
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert!(xml.contains(
        r#"<w:u w:val="single"/><w:shd w:val="clear" w:color="auto" w:fill="12AB34"/><w:vertAlign"#
    ));
    assert!(!xml.contains("pct25"));
}

#[test]
fn keeps_where_paragraphs_may_be_divided() {
    let base = body(
        r#"<w:p><w:pPr><w:keepNext/><w:keepLines w:val="0"/><w:pageBreakBefore/><w:widowControl w:val="0"/><w:spacing w:before="120"/></w:pPr></w:p><w:p/>"#,
    );
    let doc = read_docx_bytes(&base).unwrap();
    let [first, second] = &paragraphs(&doc)[..] else {
        panic!("expected two paragraphs");
    };
    let rules = |p: &Paragraph| {
        let p = &p.props;
        (
            p.keep_next,
            p.keep_lines,
            p.page_break_before,
            p.widow_control,
        )
    };
    let expected = (Some(true), Some(false), Some(true), Some(false));
    assert_eq!(rules(first), expected);
    assert_eq!(rules(second), (None, None, None, None));

    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert_eq!(read_docx_bytes(&saved).unwrap(), doc);
    let xml = part(&saved, "word/document.xml");
    let positions: Vec<usize> = [
        "keepNext",
        "keepLines",
        "pageBreakBefore",
        "widowControl",
        "spacing",
    ]
    .iter()
    .map(|name| xml.find(&format!("<w:{name}")).unwrap())
    .collect();
    assert!(positions.is_sorted(), "{positions:?}");
}

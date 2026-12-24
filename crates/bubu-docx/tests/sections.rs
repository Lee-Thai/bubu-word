mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{
    Block, Document, HeaderFooter, Inline, OpaqueBlock, OpaqueKind, PageSetup, Pages, Paragraph,
    Region, Run, Section, SectionStart,
};
use common::{build, part, Parts, NS};

const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

fn text(value: &str) -> Block {
    Block::Paragraph(Paragraph {
        content: vec![Inline::Text(Run {
            text: value.into(),
            ..Run::default()
        })],
        ..Paragraph::default()
    })
}

fn header(value: &str) -> HeaderFooter {
    HeaderFooter {
        region: Region::Header,
        pages: Pages::Default,
        blocks: vec![text(value)],
        part: None,
    }
}

fn new_break(page: PageSetup, headers: Vec<HeaderFooter>) -> Block {
    Block::Opaque(OpaqueBlock {
        kind: OpaqueKind::Section,
        xml: String::new(),
        preview: vec![],
        section: Some(Box::new(Section { page, headers })),
    })
}

fn sections(doc: &mut Document) -> Vec<&mut Section> {
    let blocks = doc.blocks.iter_mut();
    let found = blocks.filter_map(|b| match b {
        Block::Opaque(o) => o.section.as_deref_mut(),
        _ => None,
    });
    found.collect()
}

fn landscape() -> PageSetup {
    PageSetup {
        width: 16838,
        height: 11906,
        ..PageSetup::default()
    }
}

fn shown(headers: &[HeaderFooter]) -> Vec<String> {
    let one = |h: &HeaderFooter| {
        let blocks = h.blocks.clone();
        let doc = Document {
            blocks,
            ..Document::default()
        };
        doc.plain_text().trim_end().to_string()
    };
    headers.iter().map(one).collect()
}

/// Three sections. The first one has a header with raw XML that refers to a picture, and
/// the others take it over.
fn three() -> Vec<u8> {
    let raw = format!(
        r#"<w:hdr {NS}><w:p><w:r><w:t>Công ty A</w:t></w:r><w:r><w:object><x r:id="logo"/></w:object></w:r></w:p></w:hdr>"#
    );
    let rels = format!(
        r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="logo" Type="{REL}/oleObject" Target="embeddings/a.bin"/></Relationships>"#
    );
    build(Parts {
        body: r#"<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:pgSz w:w="11906" w:h="16838" w:code="9"/></w:sectPr></w:pPr></w:p><w:p><w:pPr><w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape" w:code="9"/><w:docGrid w:linePitch="360"/></w:sectPr></w:pPr></w:p><w:p/><w:sectPr><w:type w:val="oddPage"/><w:pgSz w:w="11906" w:h="16838"/><w:cols w:space="720"/></w:sectPr>"#,
        rels: &format!(r#"<Relationship Id="h1" Type="{REL}/header" Target="header1.xml"/>"#),
        files: &[
            ("word/header1.xml", &raw),
            ("word/_rels/header1.xml.rels", &rels),
        ],
        ..Parts::default()
    })
}

#[test]
fn only_the_section_that_changed_is_written_anew() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    assert_eq!(doc.page.start, SectionStart::OddPage);
    sections(&mut doc)[1].page.margin_left = 1701;
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    for kept in [
        r#"<w:pgSz w:w="11906" w:h="16838" w:code="9"/></w:sectPr>"#,
        r#"<w:pgSz w:w="16838" w:h="11906" w:orient="landscape" w:code="9"/><w:pgMar "#,
        r#"<w:sectPr><w:type w:val="oddPage"/><w:pgSz w:w="11906" w:h="16838"/><w:cols w:space="720"/></w:sectPr>"#,
    ] {
        assert!(xml.contains(kept), "missing {kept}");
    }
    assert_eq!(xml.matches("w:pgMar").count(), 1);
}

#[test]
fn a_section_can_be_turned_and_started_elsewhere() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    let all = sections(&mut doc);
    for section in all {
        let page = &mut section.page;
        (page.width, page.height) = (page.height, page.width);
        page.start = SectionStart::Continuous;
        page.title_page = true;
        page.number_start = Some(5);
    }
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert!(xml.contains(r#"<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>"#));
    assert!(xml.contains(r#"<w:pgSz w:w="11906" w:h="16838"/>"#));
    assert_eq!(xml.matches(r#"<w:type w:val="continuous"/>"#).count(), 2);
    let mut again = read_docx_bytes(&saved).unwrap();
    for (now, wanted) in sections(&mut again).iter().zip(sections(&mut doc)) {
        assert_eq!(now.page, wanted.page);
    }
}

#[test]
fn new_sections_look_like_the_one_they_were_divided_from() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    let portrait = doc.page;
    // Divides the last section in three, with a wide one in the middle.
    doc.blocks.splice(
        4..4,
        [
            text("a"),
            new_break(portrait, vec![]),
            text("b"),
            new_break(landscape(), vec![header("Phụ lục")]),
        ],
    );
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert_eq!(xml.matches("<w:sectPr").count(), 5);
    assert_eq!(xml.matches(r#"<w:cols w:space="720"/>"#).count(), 3);
    assert_eq!(xml.matches("w:headerReference").count(), 2);
    let mut again = read_docx_bytes(&saved).unwrap();
    let all = sections(&mut again);
    assert_eq!(all[2].page, portrait);
    assert_eq!(all[3].page, landscape());
    assert_eq!(shown(&all[3].headers), ["Phụ lục"]);
    // What comes back is stable.
    let twice = write_docx_bytes(&again, &saved).unwrap();
    assert_eq!(part(&twice, "word/document.xml"), xml);
}

#[test]
fn a_copied_header_becomes_a_part_of_its_own() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    let mut copy = sections(&mut doc)[0].headers[0].clone();
    copy.blocks.push(text("Chi nhánh"));
    sections(&mut doc)[1].headers = vec![copy];
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert_eq!(
        part(&saved, "word/header1.xml"),
        part(&base, "word/header1.xml")
    );
    assert!(part(&saved, "word/header2.xml").contains("Chi nhánh"));
    // The raw XML still finds the picture.
    assert!(part(&saved, "word/_rels/header2.xml.rels").contains("embeddings/a.bin"));
    let mut again = read_docx_bytes(&saved).unwrap();
    let all = sections(&mut again);
    assert_eq!(all[1].headers[0].part.as_deref(), Some("word/header2.xml"));
}

#[test]
fn an_unchanged_copy_shares_the_part() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    // As after deleting the first break: its header goes on to the next section.
    let headers = sections(&mut doc)[0].headers.clone();
    sections(&mut doc)[1].headers = headers;
    doc.blocks.remove(1);
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert_eq!(xml.matches("<w:sectPr").count(), 2);
    assert_eq!(xml.matches(r#"r:id="h1""#).count(), 1);
    assert!(!xml.contains("header2"));
}

#[test]
fn a_header_can_be_joined_with_the_one_before_again() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.headers = vec![header("Riêng")];
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let mut doc = read_docx_bytes(&saved).unwrap();
    assert_eq!(shown(&doc.headers), ["Riêng"]);
    doc.headers.clear();
    let again = write_docx_bytes(&doc, &saved).unwrap();
    let xml = part(&again, "word/document.xml");
    assert_eq!(xml.matches("w:headerReference").count(), 1);
    assert_eq!(read_docx_bytes(&again).unwrap().headers, vec![]);
}

#[test]
fn an_empty_header_hides_the_one_before() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    let mut empty = header("");
    empty.blocks = vec![Block::Paragraph(Paragraph::default())];
    doc.headers = vec![empty];
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert_eq!(shown(&read_docx_bytes(&saved).unwrap().headers), [""]);
}

#[test]
fn only_parts_that_the_document_refers_to_can_be_overwritten() {
    let base = three();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.headers = vec![HeaderFooter {
        part: Some("[Content_Types].xml".into()),
        ..header("a")
    }];
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let read = read_docx_bytes(&saved).unwrap();
    assert_eq!(read.headers[0].part.as_deref(), Some("word/header2.xml"));
}

#[test]
fn a_new_document_can_be_divided() {
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![text("a"), new_break(doc.page, vec![]), text("b")];
    doc.page = landscape();
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let mut read = read_docx_bytes(&saved).unwrap();
    assert_eq!(read.page, landscape());
    assert_eq!(sections(&mut read)[0].page, PageSetup::default());
    let xml = part(&saved, "word/document.xml");
    assert_eq!(xml.matches("w:orient").count(), 1);
}

#[test]
fn a_section_break_in_a_table_is_left_out() {
    let base = common::body(
        r#"<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="100"/></w:tblGrid><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl><w:p/>"#,
    );
    let mut doc = read_docx_bytes(&base).unwrap();
    let Block::Table(table) = &mut doc.blocks[0] else {
        panic!("no table");
    };
    table.rows[0].cells[0]
        .blocks
        .push(new_break(PageSetup::default(), vec![]));
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert!(!part(&saved, "word/document.xml").contains("sectPr"));
}

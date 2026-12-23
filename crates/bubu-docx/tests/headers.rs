mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes, write_docx_with_images, Images};
use bubu_docx_model::{
    Block, Document, Field, HeaderFooter, Image, Inline, NumberFormat, Pages, Paragraph, Region,
    Run, RunProps, Section,
};
use common::{build, part, Parts, NS};

const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PNG: &[u8] = b"\x89PNG\r\n\x1a\n and the rest of the picture";

fn rel(id: &str, kind: &str, target: &str) -> String {
    format!(r#"<Relationship Id="{id}" Type="{REL}/{kind}" Target="{target}"/>"#)
}

fn text(value: &str) -> Block {
    inlines(vec![Inline::Text(Run {
        text: value.into(),
        ..Run::default()
    })])
}

fn inlines(content: Vec<Inline>) -> Block {
    Block::Paragraph(Paragraph {
        content,
        ..Paragraph::default()
    })
}

fn header(region: Region, pages: Pages, blocks: Vec<Block>) -> HeaderFooter {
    HeaderFooter {
        region,
        pages,
        blocks,
        part: None,
    }
}

/// The headers without the parts they are from.
fn contents(headers: &[HeaderFooter]) -> Vec<HeaderFooter> {
    let mut headers = headers.to_vec();
    headers.iter_mut().for_each(|h| h.part = None);
    headers
}

/// What the break after the first section says.
fn first_section(doc: &mut Document) -> &mut Section {
    let mut blocks = doc.blocks.iter_mut();
    let found = blocks.find_map(|b| match b {
        Block::Opaque(o) => o.section.as_deref_mut(),
        _ => None,
    });
    found.expect("there is a section break")
}

fn plain(header: &HeaderFooter) -> String {
    let doc = Document {
        blocks: header.blocks.clone(),
        ..Document::default()
    };
    doc.plain_text().trim_end().to_string()
}

/// Two sections: the first with a header and a footer, the last with a footer of its own.
fn two_sections() -> Vec<u8> {
    let rels = [
        rel("h1", "header", "header1.xml"),
        rel("f1", "footer", "footer1.xml"),
        rel("f2", "footer", "/word/footer2.xml"),
    ]
    .concat();
    let gallery = format!(
        r#"<w:ftr {NS}><w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Page Numbers (Bottom of Page)"/></w:docPartObj></w:sdtPr><w:sdtContent><w:p><w:r><w:t xml:space="preserve">Trang </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE   \* MERGEFORMAT </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:proofErr w:type="x"/><w:r><w:rPr><w:b/></w:rPr><w:t>7</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t>/</w:t></w:r><w:fldSimple w:instr="NUMPAGES"><w:r><w:t>9</w:t></w:r></w:fldSimple></w:p></w:sdtContent></w:sdt></w:ftr>"#
    );
    build(Parts {
        body: r#"<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:footerReference w:type="default" r:id="f1"/><w:pgSz w:w="11906" w:h="16838" w:code="9"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/><w:pgNumType w:fmt="lowerRoman" w:start="3"/></w:sectPr></w:pPr></w:p><w:p/><w:sectPr><w:footerReference w:type="default" r:id="f2"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="-1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="100"/><w:cols w:space="720"/><w:titlePg/></w:sectPr>"#,
        settings: Some(&format!(
            "<w:settings {NS}><w:evenAndOddHeaders/></w:settings>"
        )),
        rels: &rels,
        files: &[
            (
                "word/header1.xml",
                &format!("<w:hdr {NS}><w:p><w:r><w:t>Công ty A</w:t></w:r></w:p></w:hdr>"),
            ),
            ("word/footer1.xml", &format!("<w:ftr {NS}><w:p/></w:ftr>")),
            ("word/footer2.xml", &gallery),
        ],
        ..Parts::default()
    })
}

#[test]
fn reads_every_section_with_its_own_headers() {
    let mut doc = read_docx_bytes(&two_sections()).unwrap();
    assert_eq!(doc.headers.len(), 1);
    assert_eq!(doc.headers[0].region, Region::Footer);
    let Block::Paragraph(p) = &doc.headers[0].blocks[0] else {
        panic!("the gallery is still there");
    };
    let bold = RunProps {
        bold: Some(true),
        ..RunProps::default()
    };
    assert_eq!(
        p.content[1],
        Inline::Field(Field {
            code: r" PAGE   \* MERGEFORMAT ".into(),
            props: bold,
            text: "7".into()
        })
    );
    assert!(matches!(&p.content[3], Inline::Field(f) if f.code == "NUMPAGES" && f.text == "9"));
    let page = doc.page;
    assert!(page.title_page && doc.even_and_odd);
    assert_eq!(
        (page.gutter, page.margin_top, page.number_start),
        (100, 1440, None)
    );
    let first = first_section(&mut doc);
    assert_eq!(first.headers.len(), 2);
    assert_eq!(plain(&first.headers[0]), "Công ty A");
    let page = first.page;
    assert!(!page.title_page);
    assert_eq!((page.width, page.margin_top), (11906, 1000));
    assert_eq!(
        (page.number_start, page.number_format),
        (Some(3), NumberFormat::LowerRoman)
    );
}

#[test]
fn unchanged_headers_keep_their_bytes() {
    let base = two_sections();
    let mut doc = read_docx_bytes(&base).unwrap();
    first_section(&mut doc).headers[0].blocks = vec![text("Công ty B")];
    let saved = write_docx_bytes(&doc, &base).unwrap();
    for name in ["word/footer1.xml", "word/footer2.xml", "word/settings.xml"] {
        assert_eq!(part(&saved, name), part(&base, name));
    }
    assert!(part(&saved, "word/header1.xml").contains("Công ty B"));
    assert_eq!(read_docx_bytes(&saved).unwrap(), doc);
}

#[test]
fn rewritten_page_numbers_stay_fields() {
    let base = two_sections();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.headers[0].blocks.push(text("thêm"));
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/footer2.xml");
    assert!(
        xml.contains(r#"<w:instrText xml:space="preserve"> PAGE   \* MERGEFORMAT </w:instrText>"#)
    );
    assert_eq!(read_docx_bytes(&saved).unwrap().headers, doc.headers);
}

#[test]
fn adds_headers_to_a_new_document() {
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    assert!(doc.headers.is_empty());
    let number = Inline::Field(Field {
        code: "PAGE".into(),
        text: "1".into(),
        ..Field::default()
    });
    let empty = Block::Paragraph(Paragraph::default());
    doc.headers = vec![
        header(Region::Header, Pages::Default, vec![inlines(vec![number])]),
        header(Region::Header, Pages::First, vec![empty]),
        header(Region::Footer, Pages::First, vec![text("bìa")]),
    ];
    doc.page.title_page = true;
    doc.page.number_start = Some(0);
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    let order = [
        "w:headerReference",
        "w:footerReference",
        "w:pgSz",
        "w:pgMar",
        "w:pgNumType",
        "w:titlePg",
    ];
    let at: Vec<usize> = order.iter().map(|n| xml.find(n).unwrap()).collect();
    assert!(at.is_sorted(), "{xml}");
    let types = part(&saved, "[Content_Types].xml");
    assert!(types.contains("wordprocessingml.header+xml"));
    assert!(types.contains("/word/footer1.xml"));
    // The empty one is not worth a file.
    doc.headers.remove(1);
    let read = read_docx_bytes(&saved).unwrap();
    assert_eq!(contents(&read.headers), doc.headers);
    assert_eq!(read.page, doc.page);
}

#[test]
fn replaces_a_reference_that_leads_nowhere() {
    let base = build(Parts {
        body: r#"<w:p/><w:sectPr><w:headerReference w:type="default" r:id="gone"/></w:sectPr>"#,
        ..Parts::default()
    });
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.headers = vec![header(Region::Header, Pages::Default, vec![text("a")])];
    let saved = write_docx_bytes(&doc, &base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert_eq!(xml.matches("<w:headerReference").count(), 1);
    let read = read_docx_bytes(&saved).unwrap();
    assert_eq!(contents(&read.headers), doc.headers);
}

#[test]
fn a_picture_works_in_the_text_and_in_a_header() {
    let picture = Image {
        id: "word/media/a.png".into(),
        width: 100,
        height: 100,
        ..Image::default()
    };
    let images = Images::from([(picture.id.clone(), PNG.to_vec())]);
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![text("a"), inlines(vec![Inline::Image(picture.clone())])];
    doc.headers = vec![header(
        Region::Header,
        Pages::Default,
        vec![inlines(vec![Inline::Image(picture)])],
    )];
    let saved = write_docx_with_images(&doc, &base, &images).unwrap();

    // Copying the picture of the text brings markup that points to the wrong part.
    let mut doc = read_docx_bytes(&saved).unwrap();
    let copied = doc.blocks[1].clone();
    doc.headers = vec![header(Region::Footer, Pages::Default, vec![copied])];
    let again = write_docx_bytes(&doc, &saved).unwrap();
    let footer = read_docx_bytes(&again).unwrap().headers.remove(0);
    let Block::Paragraph(p) = &footer.blocks[0] else {
        panic!("no paragraph");
    };
    assert!(matches!(&p.content[0], Inline::Image(i) if i.id == "word/media/a.png"));
    assert!(part(&again, "word/_rels/footer1.xml.rels").contains("media/a.png"));
}

#[test]
fn leaves_other_fields_alone() {
    let complex = |code: &str| {
        format!(
            r#"<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>{code}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>"#
        )
    };
    let body = format!(
        r#"<w:p>{}</w:p><w:p>{}</w:p><w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r></w:p>"#,
        complex("PAGEREF a"),
        complex("DATE"),
    );
    let base = common::body(&body);
    let doc = read_docx_bytes(&base).unwrap();
    doc.visit_paragraphs(&mut |p| {
        assert!(!p.content.iter().any(|i| matches!(i, Inline::Field(_))));
    });
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert_eq!(read_docx_bytes(&saved).unwrap(), doc);
}

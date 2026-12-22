//! Tables of contents.
mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{
    Block, Document, Inline, Link, OpaqueKind, Paragraph, ParagraphProps, Run, Toc,
};
use common::{body, paragraphs, part, runs};

const START: &str = r#"<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \o "1-3" \h \z \u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>"#;
const END: &str = r#"<w:r><w:fldChar w:fldCharType="end"/></w:r>"#;

/// An entry the way Word writes it. `start` goes in front of the link.
fn entry(start: &str, text: &str, name: &str, page: &str) -> String {
    format!(
        r#"<w:p w:rsidR="00A1"><w:pPr><w:pStyle w:val="TOC1"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9016"/></w:tabs><w:rPr><w:noProof/></w:rPr></w:pPr>{start}<w:hyperlink w:anchor="{name}" w:history="1"><w:r><w:rPr><w:noProof/></w:rPr><w:t>{text}</w:t></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:tab/></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:instrText xml:space="preserve"> PAGEREF {name} \h </w:instrText></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:t>{page}</w:t></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:hyperlink></w:p>"#
    )
}

fn two_entries() -> String {
    entry(START, "Một", "_Toc1", "1") + &entry("", "Hai", "_Toc2", "3")
}

fn toc(doc: &Document) -> &Toc {
    let mut tocs = doc.blocks.iter().filter_map(|b| match b {
        Block::Toc(toc) => Some(toc),
        _ => None,
    });
    let toc = tocs.next().expect("a table of contents");
    assert!(tocs.next().is_none());
    toc
}

fn texts(toc: &Toc) -> Vec<String> {
    toc.entries.iter().map(Paragraph::plain_text).collect()
}

/// Styles that were only offered before move into the file, so compare the blocks.
fn saved(doc: &Document, base: &[u8]) -> (Document, Vec<u8>) {
    let out = write_docx_bytes(doc, base).unwrap();
    (read_docx_bytes(&out).unwrap(), out)
}

fn count(xml: &str, what: &str) -> usize {
    xml.matches(what).count()
}

#[test]
fn reads_entries_and_writes_them_back_as_they_were() {
    let bytes = body(&format!(
        "{}<w:p>{END}</w:p><w:p><w:r><w:t>sau</w:t></w:r></w:p>",
        two_entries()
    ));
    let doc = read_docx_bytes(&bytes).unwrap();
    let found = toc(&doc);
    assert_eq!(found.code, r#" TOC \o "1-3" \h \z \u "#);
    assert_eq!(texts(found), ["Một\t1", "Hai\t3"]);
    for (entry, name) in found.entries.iter().zip(["_Toc1", "_Toc2"]) {
        let link = |r: &&Run| r.link.as_ref().unwrap().anchor.clone();
        assert!(runs(entry).iter().all(|r| link(r).as_deref() == Some(name)));
    }
    // The empty line the field ends in is a normal paragraph.
    assert_eq!(doc.blocks.len(), 3);

    let (again, out) = saved(&doc, &bytes);
    assert_eq!(again.blocks, doc.blocks);
    let xml = part(&out, "word/document.xml");
    assert_eq!(count(&xml, "PAGEREF"), 2);
    assert_eq!(count(&xml, "<w:webHidden/>"), 14);
    assert_eq!(count(&xml, r#""begin""#), count(&xml, r#""end""#));
}

#[test]
fn text_after_the_field_stays_in_its_own_paragraph() {
    let bytes = body(&format!(
        r#"{}<w:p><w:pPr><w:jc w:val="center"/></w:pPr>{END}<w:r><w:t>sau</w:t></w:r></w:p>"#,
        two_entries()
    ));
    let doc = read_docx_bytes(&bytes).unwrap();
    assert_eq!(texts(toc(&doc)), ["Một\t1", "Hai\t3"]);
    let after = paragraphs(&doc);
    assert_eq!(after.len(), 1);
    assert_eq!(after[0].plain_text(), "sau");
    assert!(after[0].props.align.is_some());
    assert_eq!(saved(&doc, &bytes).0.blocks, doc.blocks);
}

#[test]
fn a_section_break_after_the_field_survives() {
    let bytes = body(&format!(
        r#"{}<w:p><w:pPr><w:sectPr><w:type w:val="nextPage"/></w:sectPr></w:pPr>{END}</w:p><w:p/>"#,
        two_entries()
    ));
    let doc = read_docx_bytes(&bytes).unwrap();
    toc(&doc);
    assert!(
        matches!(&doc.blocks[2], Block::Opaque(o) if o.kind == OpaqueKind::Section),
        "{:?}",
        doc.blocks.len()
    );
    assert_eq!(saved(&doc, &bytes).0.blocks, doc.blocks);
}

#[test]
fn ready_made_ones_keep_their_container_around_the_title() {
    let props = r#"<w:sdtPr><w:id w:val="7"/><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr>"#;
    let bytes = common::build(common::Parts {
        body: &format!(
            r#"<w:p/><w:sdt>{props}<w:sdtContent><w:p><w:pPr><w:pStyle w:val="Muc"/></w:pPr><w:r><w:t>Mục lục</w:t></w:r></w:p>{}<w:p>{END}</w:p></w:sdtContent></w:sdt><w:p/>"#,
            two_entries()
        ),
        styles: Some(
            r#"<w:style w:type="paragraph" w:styleId="Muc"><w:name w:val="TOC Heading"/></w:style>"#,
        ),
        ..Default::default()
    });
    let mut doc = read_docx_bytes(&bytes).unwrap();
    assert_eq!(toc(&doc).sdt.as_deref(), Some(props));
    assert_eq!(doc.blocks.len(), 5);
    let check = |doc: &Document| {
        let (again, out) = saved(doc, &bytes);
        assert_eq!(again.blocks, doc.blocks);
        let xml = part(&out, "word/document.xml");
        let start = xml.find(&format!("{props}<w:sdtContent><w:p><w:pPr>"));
        let title = xml.find("Mục lục").unwrap();
        assert!(start.unwrap() < title && title < xml.find("PAGEREF").unwrap());
        assert_eq!(count(&xml, "</w:sdt>"), 1);
    };
    check(&doc);
    // The same when the entries have to be written anew.
    if let Block::Toc(toc) = &mut doc.blocks[2] {
        toc.entries.pop();
    }
    check(&doc);
}

#[test]
fn old_ones_with_fields_instead_of_links_are_understood() {
    let line = |start: &str, name: &str| {
        format!(
            r#"<w:p>{start}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK \l "{name}" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Một</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>4</w:t></w:r>{END}</w:p>"#
        )
    };
    let bytes = body(&format!("{}<w:p>{END}</w:p>", line(START, "_Toc9")));
    let doc = read_docx_bytes(&bytes).unwrap();
    assert_eq!(texts(toc(&doc)), ["Một\t4"]);
    let link = runs(&toc(&doc).entries[0])[0].link.clone().unwrap();
    assert_eq!(link.anchor.as_deref(), Some("_Toc9"));
    assert_eq!(saved(&doc, &bytes).0.blocks, doc.blocks);
}

#[test]
fn what_it_cannot_build_itself_stays_as_it_is() {
    let whole = two_entries() + &format!("<w:p>{END}</w:p>");
    for xml in [
        // A list of figures.
        whole.replace(r#"\o "1-3""#, r#"\c "Hình""#),
        // Never closed.
        two_entries(),
        // A table inside.
        whole.replacen("</w:p>", "</w:p><w:tbl/>", 1),
        whole.replacen("begin\"/>", "begin\" w:fldLock=\"1\"/>", 1),
        // Text in front of the field.
        whole.replacen("</w:pPr>", "</w:pPr><w:r><w:t>x</w:t></w:r>", 1),
        whole.replacen("<w:tab/></w:r>", "<w:tab/><w:drawing/></w:r>", 1),
    ] {
        let bytes = body(&(xml + "<w:p/>"));
        let doc = read_docx_bytes(&bytes).unwrap();
        assert!(!doc.blocks.iter().any(|b| matches!(b, Block::Toc(_))));
        let (again, out) = saved(&doc, &bytes);
        assert_eq!(again.blocks, doc.blocks);
        assert_eq!(count(&part(&out, "word/document.xml"), "PAGEREF"), 2);
    }
}

fn linked(text: &str, name: &str) -> Inline {
    Inline::Text(Run {
        text: text.into(),
        link: Some(Box::new(Link {
            anchor: Some(name.into()),
            ..Link::default()
        })),
        ..Run::default()
    })
}

fn heading(text: &str, bookmark: &str) -> Block {
    Block::Paragraph(Paragraph {
        props: ParagraphProps {
            style: Some("Heading1".into()),
            bookmark: Some(bookmark.into()),
            ..ParagraphProps::default()
        },
        content: vec![Inline::Text(Run {
            text: text.into(),
            ..Run::default()
        })],
    })
}

#[test]
fn writes_new_ones_with_bookmarks_and_styles() {
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    let props = r#"<w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr>"#;
    let styled = |style: &str| ParagraphProps {
        style: Some(style.into()),
        ..ParagraphProps::default()
    };
    doc.blocks = vec![
        Block::Paragraph(Paragraph {
            props: styled("TOCHeading"),
            content: vec![],
        }),
        Block::Toc(Toc {
            code: r#" TOC \o "1-3" \h \z \u "#.into(),
            sdt: Some(props.into()),
            entries: vec![
                Paragraph {
                    props: styled("TOC1"),
                    content: vec![linked("A & B\t1", "_Toc100")],
                },
                Paragraph {
                    props: styled("TOC2"),
                    content: vec![linked("C\t12", "_Toc200")],
                },
            ],
        }),
        heading("A & B", "_Toc100"),
        // Splitting a heading copies its bookmark, which has to stay unique.
        heading("A", "_Toc100"),
        heading("C", "_Toc200"),
    ];
    let (again, out) = saved(&doc, &base);
    assert_eq!(texts(toc(&again)), ["A & B\t1", "C\t12"]);
    let xml = part(&out, "word/document.xml");
    assert_eq!(count(&xml, "<w:sdt>"), 1);
    assert_eq!(count(&xml, "<w:hyperlink w:anchor=\"_Toc100\""), 1);
    assert_eq!(count(&xml, " PAGEREF _Toc200 \\h "), 1);
    assert_eq!(count(&xml, "w:bookmarkStart"), 2);
    assert_eq!(count(&xml, "w:bookmarkEnd"), 2);
    let styles = part(&out, "word/styles.xml");
    assert!(styles.contains(r#"w:val="toc 1""#) && styles.contains(r#"w:val="toc 2""#));
    assert!(styles.contains("TOC Heading") && !styles.contains(r#"w:val="toc 3""#));

    // Bookmarks added later do not take the ids of those in the file by then.
    let mut more = again.clone();
    more.blocks.push(heading("D", "_Toc300"));
    let xml = part(&saved(&more, &out).1, "word/document.xml");
    let ids: std::collections::HashSet<&str> = xml
        .split("<w:bookmarkStart w:id=\"")
        .skip(1)
        .map(|s| s.split('"').next().unwrap())
        .collect();
    assert_eq!(ids.len(), 3);
}

#[test]
fn an_empty_one_is_still_a_whole_field() {
    let base = blank_docx();
    let mut doc = read_docx_bytes(&base).unwrap();
    doc.blocks = vec![Block::Toc(Toc {
        code: " TOC ".into(),
        ..Toc::default()
    })];
    let (again, _) = saved(&doc, &base);
    assert_eq!(toc(&again).entries.len(), 1);
}

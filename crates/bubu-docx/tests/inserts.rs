//! Links, page breaks and lines between paragraphs.
mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{
    Block, Document, Inline, Link, OpaqueKind, Paragraph, ParagraphBorder, ParagraphBorders,
    ParagraphProps, Run, RunProps,
};
use common::{body, build, paragraphs, part, runs, Parts};

const RELS: &str = r#"<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://vi-du.test/?a=1&amp;b=2" TargetMode="External"/>"#;

fn file(body: &str) -> Vec<u8> {
    build(Parts {
        body,
        rels: RELS,
        ..Parts::default()
    })
}

/// What a file looks like after it was opened and saved.
fn saved(bytes: &[u8]) -> (Document, Vec<u8>) {
    let doc = read_docx_bytes(bytes).unwrap();
    let out = write_docx_bytes(&doc, bytes).unwrap();
    assert_eq!(read_docx_bytes(&out).unwrap(), doc);
    (doc, out)
}

fn linked(text: &str, url: &str) -> Inline {
    Inline::Text(Run {
        text: text.into(),
        props: RunProps {
            style: Some("Hyperlink".into()),
            ..RunProps::default()
        },
        link: Some(Box::new(Link {
            url: Some(url.into()),
            ..Link::default()
        })),
    })
}

fn with_content(content: Vec<Inline>) -> Document {
    let mut doc = read_docx_bytes(&blank_docx()).unwrap();
    doc.blocks = vec![Block::Paragraph(Paragraph {
        content,
        ..Paragraph::default()
    })];
    doc
}

#[test]
fn reads_links_and_keeps_every_attribute() {
    let bytes = file(
        r#"<w:p><w:r><w:t>a</w:t></w:r><w:hyperlink r:id="r1" w:anchor="muc" w:tooltip="Gợi &quot;ý&quot;" w:tgtFrame="_blank" w:history="1"><w:r><w:t>b</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>c</w:t></w:r></w:hyperlink><w:hyperlink w:anchor="khac"><w:r><w:t>d</w:t></w:r></w:hyperlink><w:r><w:t>e</w:t></w:r></w:p>"#,
    );
    let (doc, out) = saved(&bytes);
    let runs = runs(paragraphs(&doc)[0]);
    let texts: Vec<_> = runs.iter().map(|r| r.text.as_str()).collect();
    assert_eq!(texts, ["a", "b", "c", "d", "e"]);
    let link = runs[1].link.as_ref().unwrap();
    assert_eq!(link.url.as_deref(), Some("https://vi-du.test/?a=1&b=2"));
    assert_eq!(link.anchor.as_deref(), Some("muc"));
    assert_eq!(link.tooltip.as_deref(), Some("Gợi \"ý\""));
    assert_eq!(link.extra, [("w:tgtFrame".into(), "_blank".into())]);
    assert_eq!(runs[2].link, runs[1].link);
    assert_eq!(runs[3].link.as_ref().unwrap().url, None);
    assert!(runs[0].link.is_none() && runs[4].link.is_none());
    let xml = part(&out, "word/document.xml");
    assert_eq!(xml.matches("<w:hyperlink").count(), 2);
    // The address the file already had is used again.
    let rels = part(&out, "word/_rels/document.xml.rels");
    assert_eq!(rels.matches("/hyperlink\"").count(), 1);
}

#[test]
fn links_it_cannot_edit_stay_as_they_are() {
    for link in [
        r#"<w:hyperlink r:id="unknown"><w:r><w:t>x</w:t></w:r></w:hyperlink>"#,
        r#"<w:hyperlink w:anchor="a"><w:r><w:t>x</w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r></w:hyperlink>"#,
        r#"<w:hyperlink w:anchor="a"><w:bookmarkStart w:id="1" w:name="b"/><w:r><w:t>x</w:t></w:r></w:hyperlink>"#,
        r#"<w:hyperlink w:anchor="a"/>"#,
    ] {
        let bytes = file(&format!("<w:p>{link}</w:p>"));
        let (doc, out) = saved(&bytes);
        match &paragraphs(&doc)[0].content[..] {
            [Inline::Opaque(o)] => assert_eq!(o.kind, OpaqueKind::Link),
            other => panic!("{other:?}"),
        }
        assert!(part(&out, "word/document.xml").contains(link));
    }
}

#[test]
fn adds_every_new_address_once_and_the_style() {
    let doc = with_content(vec![
        linked("một", "https://a.test/?x=1&y=\"2\""),
        linked("hai", "mailto:b@c.test"),
        linked("ba", "https://a.test/?x=1&y=\"2\""),
    ]);
    let out = write_docx_bytes(&doc, &blank_docx()).unwrap();
    let rels = part(&out, "word/_rels/document.xml.rels");
    assert_eq!(rels.matches("TargetMode=\"External\"").count(), 2);
    assert!(rels.contains("https://a.test/?x=1&amp;y=&quot;2&quot;"));
    let styles = part(&out, "word/styles.xml");
    assert_eq!(styles.matches("w:styleId=\"Hyperlink\"").count(), 1);
    assert_eq!(read_docx_bytes(&out).unwrap().blocks, doc.blocks);
}

#[test]
fn uses_the_link_style_of_the_file() {
    let bytes = build(Parts {
        body: "<w:p/>",
        styles: Some(
            r#"<w:style w:type="character" w:styleId="Siuktni"><w:name w:val="Hyperlink"/></w:style>"#,
        ),
        ..Parts::default()
    });
    let doc = read_docx_bytes(&bytes).unwrap();
    let ids: Vec<_> = doc
        .styles
        .iter()
        .filter(|s| s.name == "Hyperlink")
        .map(|s| s.id.as_str())
        .collect();
    assert_eq!(ids, ["Siuktni"]);
}

#[test]
fn page_breaks_are_part_of_the_text() {
    let bytes = body(
        r#"<w:p><w:r><w:t>a</w:t><w:br w:type="page"/><w:t>b</w:t><w:br/></w:r></w:p><w:p><w:r><w:br w:type="column"/></w:r></w:p>"#,
    );
    let (doc, out) = saved(&bytes);
    assert_eq!(runs(paragraphs(&doc)[0])[0].text, "a\u{c}b\n");
    let xml = part(&out, "word/document.xml");
    assert!(xml.contains(r#"a</w:t><w:br w:type="page"/><w:t xml:space="preserve">b"#));
    assert!(xml.contains(r#"<w:br w:type="column"/>"#));
}

#[test]
fn reads_and_writes_lines_around_paragraphs() {
    let bytes = body(
        r#"<w:p><w:pPr><w:pBdr><w:top w:val="double" w:sz="4" w:space="3" w:color="FF0000"/><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/><w:between w:val="single" w:sz="4"/><w:bar w:val="single" w:sz="4"/></w:pBdr></w:pPr></w:p>"#,
    );
    let (doc, out) = saved(&bytes);
    let borders = paragraphs(&doc)[0].props.borders.clone().unwrap();
    let line = |style: &str, size, color: Option<&str>, space| {
        Some(ParagraphBorder {
            style: style.into(),
            size,
            color: color.map(Into::into),
            space,
        })
    };
    assert_eq!(borders.top, line("double", 4, Some("FF0000"), 3));
    assert_eq!(borders.bottom, line("single", 6, None, 1));
    assert_eq!(borders.between, line("single", 4, None, 0));
    assert_eq!(borders.extra.len(), 1);
    let xml = part(&out, "word/document.xml");
    let at = |s: &str| xml.find(s).unwrap();
    assert!(at("<w:bottom") < at("<w:between") && at("<w:between") < at("<w:bar"));
}

#[test]
fn a_line_stands_where_the_schema_wants_it() {
    let mut doc = with_content(vec![]);
    let Block::Paragraph(p) = &mut doc.blocks[0] else {
        unreachable!()
    };
    p.props = ParagraphProps {
        space_after: Some(0),
        borders: Some(Box::new(ParagraphBorders {
            bottom: Some(ParagraphBorder {
                style: "single".into(),
                size: 6,
                color: None,
                space: 1,
            }),
            ..ParagraphBorders::default()
        })),
        extra: vec!["<w:keepNext/>".into(), "<w:shd w:val=\"clear\"/>".into()],
        ..ParagraphProps::default()
    };
    let out = write_docx_bytes(&doc, &blank_docx()).unwrap();
    let xml = part(&out, "word/document.xml");
    let at = |s: &str| xml.find(s).unwrap();
    assert!(at("<w:keepNext") < at("<w:pBdr") && at("<w:pBdr") < at("<w:shd"));
    assert!(at("<w:shd") < at("<w:spacing"));
}

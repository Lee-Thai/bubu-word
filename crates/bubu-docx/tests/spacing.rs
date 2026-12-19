mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes};
use common::{body, build, paragraphs, part, Parts, NS};

#[test]
fn contextual_spacing_comes_back_in_its_place() {
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:pPr><w:spacing w:after="200"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:p><w:p><w:pPr><w:contextualSpacing w:val="0"/></w:pPr></w:p><w:p/>"#,
    ))
    .unwrap();
    let read: Vec<_> = paragraphs(&doc)
        .iter()
        .map(|p| p.props.contextual_spacing)
        .collect();
    assert_eq!(read, [Some(true), Some(false), None]);
    assert!(paragraphs(&doc).iter().all(|p| p.props.extra.is_empty()));

    let xml = part(
        &write_docx_bytes(&doc, &blank_docx()).unwrap(),
        "word/document.xml",
    );
    let at = |s: &str| xml.find(s).unwrap();
    assert!(at("<w:ind") < at("<w:contextualSpacing/>"));
    assert!(xml.contains(r#"<w:contextualSpacing w:val="0"/>"#));
}

#[test]
fn styles_pass_contextual_spacing_on() {
    let doc = read_docx_bytes(&build(Parts {
        body: "<w:p/>",
        styles: Some(
            r#"<w:style w:type="paragraph" w:styleId="A"><w:name w:val="A"/><w:pPr><w:contextualSpacing/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="B"><w:name w:val="B"/><w:basedOn w:val="A"/></w:style>"#,
        ),
        ..Parts::default()
    }))
    .unwrap();
    let b = doc.styles.iter().find(|s| s.id == "B").unwrap();
    assert_eq!(b.paragraph.contextual_spacing, Some(true));
}

#[test]
fn only_files_that_ask_for_it_add_spacing() {
    let added = |compat: &str| {
        let settings = format!("<w:settings {NS}><w:compat>{compat}</w:compat></w:settings>");
        let parts = Parts {
            body: "<w:p/>",
            settings: Some(&settings),
            ..Parts::default()
        };
        read_docx_bytes(&build(parts)).unwrap().spacing_added
    };
    assert!(added("<w:doNotUseHTMLParagraphAutoSpacing/>"));
    assert!(!added(r#"<w:doNotUseHTMLParagraphAutoSpacing w:val="0"/>"#));
    assert!(!added(""));
    assert!(!read_docx_bytes(&body("<w:p/>")).unwrap().spacing_added);
    assert!(!read_docx_bytes(&blank_docx()).unwrap().spacing_added);
}

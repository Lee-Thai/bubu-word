//! Korean text: its own font next to the one of Latin text, and letters stored apart.

mod common;

use bubu_docx::{read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{Block, Document, Inline, RunProps};
use common::{body, build, paragraphs, part, runs, Parts};

fn run(props: &str, text: &str) -> String {
    format!("<w:p><w:r><w:rPr>{props}</w:rPr><w:t>{text}</w:t></w:r></w:p>")
}

/// The fonts of the first run after saving, without changing anything before.
fn saved_fonts(fonts: &str) -> String {
    let base = body(&run(fonts, "한글"));
    let doc = read_docx_bytes(&base).unwrap();
    let saved = write_docx_bytes(&doc, &base).unwrap();
    assert_eq!(
        read_docx_bytes(&saved).unwrap(),
        doc,
        "reads the same again"
    );
    save(&base, |_| {})
}

fn save(base: &[u8], change: impl Fn(&mut RunProps)) -> String {
    let mut doc: Document = read_docx_bytes(base).unwrap();
    let Block::Paragraph(p) = &mut doc.blocks[0] else {
        panic!("no paragraph");
    };
    let Inline::Text(r) = &mut p.content[0] else {
        panic!("no text");
    };
    change(&mut r.props);
    let saved = write_docx_bytes(&doc, base).unwrap();
    let xml = part(&saved, "word/document.xml");
    assert!(xml.matches("<w:rFonts").count() <= 1, "{xml}");
    let start = xml.find("<w:rFonts").expect("no fonts");
    let end = start + xml[start..].find("/>").unwrap() + 2;
    xml[start..end].to_string()
}

fn pick(font: &str) -> impl Fn(&mut RunProps) + '_ {
    move |props| {
        props.font = Some(font.into());
        props.font_asian = Some(font.into());
    }
}

#[test]
fn keeps_the_font_of_korean_text() {
    assert_eq!(
        saved_fonts(
            r#"<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="맑은 고딕" w:hint="eastAsia"/>"#
        ),
        r#"<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="맑은 고딕" w:cs="Arial" w:hint="eastAsia"/>"#
    );
}

#[test]
fn does_not_invent_a_font_for_korean_text() {
    // Without one the style decides, and that may be a Korean font.
    assert_eq!(
        saved_fonts(r#"<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>"#),
        r#"<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>"#
    );
}

#[test]
fn keeps_what_it_does_not_know() {
    for fonts in [
        r#"<w:rFonts w:hint="eastAsia"/>"#,
        r#"<w:rFonts w:eastAsia="바탕" w:hint="eastAsia"/>"#,
        r#"<w:rFonts w:eastAsiaTheme="minorEastAsia"/>"#,
        r#"<w:rFonts w:eastAsia="바탕" w:cs="Arial"/>"#,
    ] {
        assert_eq!(saved_fonts(fonts), fonts);
    }
}

#[test]
fn a_picked_font_replaces_all_others() {
    for fonts in [
        r#"<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="바탕"/>"#,
        r#"<w:rFonts w:eastAsiaTheme="minorEastAsia" w:eastAsia="바탕" w:cstheme="minorBidi"/>"#,
        r#"<w:rFonts w:eastAsia="바탕"/>"#,
    ] {
        assert_eq!(
            save(&body(&run(fonts, "한글")), pick("굴림")),
            r#"<w:rFonts w:ascii="굴림" w:hAnsi="굴림" w:eastAsia="굴림" w:cs="굴림"/>"#
        );
    }
}

#[test]
fn styles_pass_the_font_on() {
    let base = build(Parts {
        body: "<w:p/>",
        styles: Some(
            r#"<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="바탕"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Calibri"/></w:rPr></w:style>"#,
        ),
        ..Parts::default()
    });
    let doc = read_docx_bytes(&base).unwrap();
    let normal = &doc.styles.iter().find(|s| s.id == "a").unwrap().run;
    assert_eq!(normal.font.as_deref(), Some("Calibri"));
    assert_eq!(normal.font_asian.as_deref(), Some("바탕"));
}

#[test]
fn joins_letters_stored_apart() {
    let apart = "\u{1112}\u{1161}\u{11ab}\u{1100}\u{1173}\u{11af}";
    let doc = read_docx_bytes(&body(&run("", apart))).unwrap();
    assert_eq!(runs(paragraphs(&doc)[0])[0].text, "한글");
}

mod common;

use bubu_docx::{blank_docx, read_docx_bytes, write_docx_bytes};
use bubu_docx_model::{TabAlign, TabLeader, TabStop};
use common::{body, build, paragraphs, part, Parts, NS};

const fn stop(pos: i32, align: TabAlign, leader: Option<TabLeader>) -> TabStop {
    TabStop { pos, align, leader }
}

#[test]
fn tab_stops_come_back_in_their_place() {
    let doc = read_docx_bytes(&body(
        r#"<w:p><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9000"/><w:tab w:val="start" w:pos="-100"/><w:tab w:val="clear" w:pos="720"/></w:tabs><w:spacing w:after="200"/></w:pPr></w:p>"#,
    ))
    .unwrap();
    let p = paragraphs(&doc)[0];
    assert!(p.props.extra.is_empty());
    assert_eq!(
        p.props.tabs.as_deref().unwrap(),
        [
            stop(-100, TabAlign::Left, None),
            stop(720, TabAlign::Clear, None),
            stop(9000, TabAlign::Right, Some(TabLeader::Dot)),
        ]
    );

    let bytes = write_docx_bytes(&doc, &blank_docx()).unwrap();
    let xml = part(&bytes, "word/document.xml");
    assert!(
        xml.contains(r#"<w:tab w:val="right" w:leader="dot" w:pos="9000"/></w:tabs><w:spacing"#)
    );
    let again = read_docx_bytes(&bytes).unwrap();
    assert_eq!(paragraphs(&again)[0].props.tabs, p.props.tabs);
}

#[test]
fn unknown_tab_stops_stay_as_they_are() {
    let tabs =
        r#"<w:tabs><w:tab w:val="num" w:pos="360"/><w:tab w:val="left" w:pos="900"/></w:tabs>"#;
    let doc = read_docx_bytes(&body(&format!("<w:p><w:pPr>{tabs}</w:pPr></w:p>"))).unwrap();
    assert_eq!(paragraphs(&doc)[0].props.tabs, None);
    let bytes = write_docx_bytes(&doc, &blank_docx()).unwrap();
    assert!(part(&bytes, "word/document.xml").contains(tabs));
}

#[test]
fn styles_add_and_clear_tab_stops() {
    let doc = read_docx_bytes(&build(Parts {
        body: "<w:p/>",
        styles: Some(
            r#"<w:style w:type="paragraph" w:styleId="A"><w:name w:val="A"/><w:pPr><w:tabs><w:tab w:val="center" w:pos="4500"/><w:tab w:val="right" w:pos="9000"/></w:tabs></w:pPr></w:style><w:style w:type="paragraph" w:styleId="B"><w:name w:val="B"/><w:basedOn w:val="A"/><w:pPr><w:tabs><w:tab w:val="clear" w:pos="4500"/><w:tab w:val="left" w:pos="1000"/></w:tabs></w:pPr></w:style>"#,
        ),
        ..Parts::default()
    }))
    .unwrap();
    let b = doc.styles.iter().find(|s| s.id == "B").unwrap();
    assert_eq!(
        b.paragraph.tabs.as_deref().unwrap(),
        [
            stop(1000, TabAlign::Left, None),
            stop(9000, TabAlign::Right, None),
        ]
    );
}

#[test]
fn reads_the_distance_of_default_stops() {
    let read = |value: &str| {
        let settings = format!("<w:settings {NS}>{value}</w:settings>");
        let parts = Parts {
            body: "<w:p/>",
            settings: Some(&settings),
            ..Parts::default()
        };
        read_docx_bytes(&build(parts)).unwrap().default_tab
    };
    assert_eq!(read(r#"<w:defaultTabStop w:val="567"/>"#), 567);
    assert_eq!(read(r#"<w:defaultTabStop w:val="0"/>"#), 720);
    assert_eq!(read(""), 720);
}

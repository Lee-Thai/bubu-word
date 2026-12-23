//! Text, formatting, styles, fields and headers.

mod common;

use bubu_docx_model::{Align, Inline, Region, VertAlign};
use common::{long_sprm, paragraphs, part, plc, read, sprm, text, word, Doc};

#[test]
fn reads_text_in_two_bytes_for_each_character() {
    let doc = Doc::new()
        .paragraph("Hợp đồng số 1")
        .paragraph("")
        .paragraph("Kết thúc")
        .build();
    let document = read(&doc);
    let texts: Vec<String> = paragraphs(&document).iter().map(|p| text(p)).collect();
    assert_eq!(texts, ["Hợp đồng số 1", "", "Kết thúc"]);
}

#[test]
fn reads_text_in_one_byte_for_each_character() {
    let mut doc = Doc::new();
    doc.narrow = true;
    // Curly quotes and a dash have places of their own in this encoding.
    doc.run("Plain \u{93}text\u{94} \u{96} \u{e9}", &sprm(0x0835, &[1]))
        .end('\r', 0, &[]);
    let document = read(&doc.build());
    let all = paragraphs(&document);
    assert_eq!(text(all[0]), "Plain “text” – é");
    let Inline::Text(run) = &all[0].content[0] else {
        panic!("not text");
    };
    assert_eq!(run.props.bold, Some(true));
}

#[test]
fn reads_text_from_pieces_in_any_order() {
    let doc = {
        let mut doc = Doc::new();
        doc.run("haiMột", &[]).end('\r', 0, &[]);
        doc
    };
    let (main, mut table) = doc.streams();
    let at = |unit: u32| common::TEXT_AT as u32 + unit * 2;
    let piece = |place: u32| {
        let mut piece = vec![0; 8];
        piece[2..6].copy_from_slice(&place.to_le_bytes());
        piece
    };
    let pieces = plc(&[0, 3, 6, 7], &[piece(at(3)), piece(at(0)), piece(at(6))]);
    let mut all = vec![2];
    all.extend((pieces.len() as u32).to_le_bytes());
    all.extend(pieces);
    let mut main = main;
    let entry = 0x9A + 33 * 8;
    main[entry..entry + 4].copy_from_slice(&(table.len() as u32).to_le_bytes());
    main[entry + 4..entry + 8].copy_from_slice(&(all.len() as u32).to_le_bytes());
    table.extend(all);
    let document = read(&common::pack(&main, &table, &[]));
    assert_eq!(text(paragraphs(&document)[0]), "Mộthai");
}

#[test]
fn reads_character_formatting() {
    let changes = [
        sprm(0x0835, &[1]),
        sprm(0x0836, &[1]),
        sprm(0x2A3E, &[1]),
        sprm(0x4A43, &word(28)),
        sprm(0x4A4F, &word(1)),
        sprm(0x4A51, &word(1)),
        sprm(0x6870, &[0xFF, 0, 0, 0]),
        sprm(0x2A0C, &[7]),
        sprm(0x2A48, &[1]),
    ]
    .concat();
    let doc = Doc::new()
        .run("có ", &changes)
        .run("không", &[])
        .end('\r', 0, &[])
        .build();
    let document = read(&doc);
    let content = &paragraphs(&document)[0].content;
    let (Inline::Text(first), Inline::Text(second)) = (&content[0], &content[1]) else {
        panic!("not text");
    };
    let props = &first.props;
    assert_eq!((props.bold, props.italic), (Some(true), Some(true)));
    assert_eq!(props.underline.as_deref(), Some("single"));
    assert_eq!(props.size, Some(28));
    assert_eq!(props.font.as_deref(), Some("Arial"));
    assert_eq!(props.color.as_deref(), Some("FF0000"));
    assert_eq!(props.highlight.as_deref(), Some("yellow"));
    assert_eq!(props.vert_align, Some(VertAlign::Super));
    assert_eq!(second.text, "không");
    assert_eq!(second.props.bold, None);
}

#[test]
fn reads_paragraph_formatting() {
    let changes = [
        sprm(0x2403, &[3]),
        sprm(0x840F, &word(720)),
        sprm(0x8411, &word(-360)),
        sprm(0xA413, &word(120)),
        sprm(0xA414, &word(60)),
        sprm(0x6412, &[0x68, 1, 1, 0]),
        sprm(0x2407, &[1]),
        // A tab stop on the right with dots.
        long_sprm(0xC60D, &[0, 1, 0x28, 0x23, 2 | 1 << 3]),
    ]
    .concat();
    let doc = Doc::new().run("a\tb", &[]).end('\r', 0, &changes).build();
    let document = read(&doc);
    let props = &paragraphs(&document)[0].props;
    assert_eq!(props.align, Some(Align::Justify));
    assert_eq!(
        (props.indent_left, props.indent_first),
        (Some(720), Some(-360))
    );
    assert_eq!(
        (props.space_before, props.space_after),
        (Some(120), Some(60))
    );
    assert_eq!(props.line.as_ref().map(|l| l.value), Some(360));
    assert_eq!(props.page_break_before, Some(true));
    assert_eq!(props.tabs.as_ref().map(|t| t[0].pos), Some(9000));
}

#[test]
fn reads_styles_and_what_differs_from_them() {
    let doc = Doc::new()
        .run("Đầu ", &[])
        // The opposite of the style, which is bold.
        .run("đề", &sprm(0x0835, &[0x81]))
        .end('\r', 1, &[])
        .build();
    let document = read(&doc);
    let paragraph = paragraphs(&document)[0];
    assert_eq!(paragraph.props.style.as_deref(), Some("Heading1"));
    let style = document.styles.iter().find(|s| s.id == "Heading1").unwrap();
    // The name in the file depends on the language of Word.
    assert_eq!(style.name, "heading 1");
    assert_eq!(style.run.bold, Some(true));
    assert_eq!(style.run.size, Some(26));
    assert_eq!(style.paragraph.align, Some(Align::Center));
    let Inline::Text(run) = &paragraph.content[1] else {
        panic!("not text");
    };
    assert_eq!(run.props.bold, Some(false));
}

#[test]
fn reads_formatting_from_a_quick_save() {
    let mut doc = Doc::new();
    doc.paragraph("đậm");
    let (mut main, mut table) = doc.streams();
    // The whole piece is bold: number 0x55 of the short form.
    let mut piece = vec![0; 8];
    piece[2..6].copy_from_slice(&(common::TEXT_AT as u32).to_le_bytes());
    piece[6..8].copy_from_slice(&(0x55u16 << 1 | 1 << 8).to_le_bytes());
    let pieces = plc(&[0, 4], &[piece]);
    let mut all = vec![2];
    all.extend((pieces.len() as u32).to_le_bytes());
    all.extend(pieces);
    let entry = 0x9A + 33 * 8;
    main[entry..entry + 4].copy_from_slice(&(table.len() as u32).to_le_bytes());
    table.extend(all);
    let document = read(&common::pack(&main, &table, &[]));
    let Inline::Text(run) = &paragraphs(&document)[0].content[0] else {
        panic!("not text");
    };
    assert_eq!(run.props.bold, Some(true));
}

#[test]
fn reads_links_and_page_numbers() {
    let special = sprm(0x0855, &[1]);
    let doc = Doc::new()
        .run("\u{13}", &special)
        .run(" HYPERLINK \"https://example.com/a?b=1&c=2\" ", &[])
        .run("\u{14}", &special)
        .run("trang thử", &sprm(0x2A3E, &[1]))
        .run("\u{15}", &special)
        .run(" và ", &[])
        .run("\u{13}", &special)
        .run(" PAGE ", &[])
        .run("\u{14}", &special)
        .run("7", &[])
        .run("\u{15}", &special)
        .end('\r', 0, &[])
        .build();
    let document = read(&doc);
    let content = &paragraphs(&document)[0].content;
    let Inline::Text(link) = &content[0] else {
        panic!("not text");
    };
    assert_eq!(link.text, "trang thử");
    let url = link.link.as_ref().and_then(|l| l.url.as_deref());
    assert_eq!(url, Some("https://example.com/a?b=1&c=2"));
    let Inline::Field(number) = &content[2] else {
        panic!("not a field");
    };
    assert_eq!((number.code.trim(), number.text.as_str()), ("PAGE", "7"));
}

#[test]
fn keeps_changes_that_were_tracked() {
    let doc = Doc::new()
        .run("cũ", &sprm(0x0800, &[1]))
        .run("mới", &sprm(0x0801, &[1]))
        .end('\r', 0, &[])
        .build();
    let xml = part(&doc, "word/document.xml");
    assert!(xml.contains("<w:del "));
    assert!(xml.contains(r#"<w:delText xml:space="preserve">cũ</w:delText>"#));
    assert!(xml.contains("<w:ins "));
}

#[test]
fn reads_headers_footers_and_the_page() {
    let mut doc = Doc::new();
    doc.section = [
        sprm(0xB01F, &word(11906)),
        sprm(0xB020, &word(16838)),
        sprm(0xB021, &word(1701)),
        sprm(0x9023, &word(1134)),
        sprm(0x300A, &[1]),
    ]
    .concat();
    doc.paragraph("Nội dung").end_main();
    // Six separators of notes, without text, and then those of the section.
    let start = doc.length();
    let mut places = vec![0; 8];
    doc.paragraph("Đầu trang").paragraph("");
    places.push(doc.length() - start);
    places.push(doc.length() - start);
    doc.paragraph("Chân trang").paragraph("");
    places.push(doc.length() - start);
    doc.paragraph("Trang đầu").paragraph("");
    places.push(doc.length() - start);
    places.push(doc.length() - start);
    let length = doc.length() - start;
    doc.other_text(0x54, length).table(11, plc(&places, &[]));
    let document = read(&doc.build());
    assert_eq!(paragraphs(&document).len(), 1);
    assert_eq!(
        (document.page.width, document.page.margin_left),
        (11906, 1701)
    );
    assert_eq!(document.page.margin_top, 1134);
    assert!(document.page.title_page);
    let found: Vec<(Region, String)> = document
        .headers
        .iter()
        .map(|h| {
            let mut all = String::new();
            for block in &h.blocks {
                if let bubu_docx_model::Block::Paragraph(p) = block {
                    all.push_str(&text(p));
                }
            }
            (h.region, all)
        })
        .collect();
    assert_eq!(found.len(), 3);
    assert!(found.contains(&(Region::Header, "Đầu trang".into())));
    assert!(found.contains(&(Region::Footer, "Chân trang".into())));
    assert!(found.contains(&(Region::Header, "Trang đầu".into())));
}

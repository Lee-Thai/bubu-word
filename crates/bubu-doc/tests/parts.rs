//! Tables, lists and pictures.

mod common;

use bubu_docx_model::{Block, Inline, Table};
use common::{paragraphs, read, row, sprm, text, word, Doc, LINE, NO_LINE};

fn table(document: &bubu_docx_model::Document) -> &Table {
    let found = document.blocks.iter().find_map(|b| match b {
        Block::Table(table) => Some(table),
        _ => None,
    });
    found.expect("has a table")
}

fn cell_text(table: &Table, row: usize, cell: usize) -> String {
    let blocks = &table.rows[row].cells[cell].blocks;
    let texts = blocks.iter().map(|b| match b {
        Block::Paragraph(p) => text(p),
        _ => String::new(),
    });
    texts.collect::<Vec<_>>().join("|")
}

#[test]
fn reads_tables_with_merged_cells() {
    const START: u16 = 0x60;
    const GOES_ON: u16 = 0x20;
    let doc = Doc::new()
        .paragraph("Trước")
        .cell("STT")
        .cell("Tên")
        .cell("Giá")
        .end(
            '\u{7}',
            0,
            &row(
                &[-108, 892, 3892, 5892],
                &[(START, LINE), (0, LINE), (0, LINE)],
            ),
        )
        .cell("")
        .run("một", &[])
        .end('\r', 0, &sprm(0x2416, &[1]))
        .cell("hai")
        .end(
            '\u{7}',
            0,
            &row(&[-108, 892, 5892], &[(GOES_ON, LINE), (0, NO_LINE)]),
        )
        .paragraph("Sau")
        .build();
    let document = read(&doc);
    let all: Vec<String> = paragraphs(&document).iter().map(|p| text(p)).collect();
    assert_eq!(all, ["Trước", "Sau"]);
    let table = table(&document);
    assert_eq!(table.grid, [1000, 3000, 2000]);
    assert_eq!(table.rows.len(), 2);
    let first = &table.rows[0].cells[0];
    assert_eq!((first.props.row_span, first.props.col_span), (2, 1));
    assert_eq!(cell_text(table, 0, 2), "Giá");
    // The cell under the merged one is part of it, so this is the only one here.
    let last = table.rows[1].cells.last().unwrap();
    assert_eq!(last.props.col_span, 2);
    assert_eq!(
        cell_text(table, 1, table.rows[1].cells.len() - 1),
        "một|hai"
    );
}

#[test]
fn keeps_all_text_when_the_row_says_nothing_about_its_cells() {
    let bare = [sprm(0x2416, &[1]), sprm(0x2417, &[1])].concat();
    let doc = Doc::new()
        .cell("một")
        .cell("hai")
        .end('\u{7}', 0, &bare)
        .paragraph("Sau")
        .build();
    let xml = common::part(&doc, "word/document.xml");
    for text in ["một", "hai", "Sau"] {
        assert!(xml.contains(text), "{text} is missing");
    }
    read(&doc);
}

#[test]
fn reads_lists() {
    let mut level = vec![0; 28];
    level[0] = 3;
    level[24] = 0;
    level[25] = 8;
    level.extend([sprm(0x840F, &word(720)), sprm(0x8411, &word(-360))].concat());
    level.extend(2u16.to_le_bytes());
    level.extend("\u{0}.".encode_utf16().flat_map(u16::to_le_bytes));
    let mut lists = vec![1, 0];
    let mut entry = vec![0; 28];
    entry[0] = 77;
    entry[26] = 1;
    lists.extend(entry);
    lists.extend(level);
    let mut uses = 1u32.to_le_bytes().to_vec();
    let mut entry = vec![0; 16];
    entry[0] = 77;
    uses.extend(entry);
    uses.extend([0xFF; 4]);
    let item = [sprm(0x260A, &[0]), sprm(0x460B, &word(1))].concat();
    let doc = Doc::new()
        .run("mục", &[])
        .end('\r', 0, &item)
        .table(73, lists)
        .table(74, uses)
        .build();
    let document = read(&doc);
    let list = paragraphs(&document)[0].props.list.expect("a list");
    let found = document.numbering.iter().find(|n| n.num_id == list.num_id);
    let level = &found.expect("its numbering").levels[0];
    assert_eq!((level.start, level.text.as_str()), (3, "%1."));
    assert_eq!(level.indent_left, 720);
}

fn record(version: u16, instance: u16, kind: u16, body: &[u8]) -> Vec<u8> {
    let mut all = (version | instance << 4).to_le_bytes().to_vec();
    all.extend(kind.to_le_bytes());
    all.extend((body.len() as u32).to_le_bytes());
    all.extend(body);
    all
}

/// `goal` and `cut` are in twips. The size is half of the goal without what is cut.
fn picture(goal: (i32, i32), cut: i32, options: &[(u16, u32)]) -> Vec<u8> {
    let mut head = vec![0; 68];
    head[4] = 68;
    head[6] = 100;
    head[28..30].copy_from_slice(&word(goal.0));
    head[30..32].copy_from_slice(&word(goal.1));
    head[32..34].copy_from_slice(&word(500));
    head[34..36].copy_from_slice(&word(500));
    head[36..38].copy_from_slice(&word(cut));
    let mut about = 1026u32.to_le_bytes().to_vec();
    about.extend(0xA00u32.to_le_bytes());
    let mut list = Vec::new();
    for (id, value) in options {
        list.extend(id.to_le_bytes());
        list.extend(value.to_le_bytes());
    }
    let shape = [
        record(2, 75, 0xF00A, &about),
        record(3, options.len() as u16, 0xF00B, &list),
    ]
    .concat();
    head.extend(record(15, 0, 0xF004, &shape));
    let content = [&[0; 17][..], b"\x89PNG\r\n\x1a\nmade up"].concat();
    head.extend(record(0, 0x6E0, 0xF01E, &content));
    let length = head.len() as u32;
    head[..4].copy_from_slice(&length.to_le_bytes());
    head
}

fn read_picture(data: Vec<u8>) -> bubu_docx_model::Image {
    let mut doc = Doc::new();
    doc.data = data;
    let place = [sprm(0x0855, &[1]), sprm(0x6A03, &[0; 4])].concat();
    doc.run("\u{1}", &place).end('\r', 0, &[]);
    let document = read(&doc.build());
    match &paragraphs(&document)[0].content[..] {
        [Inline::Image(image)] => image.clone(),
        other => panic!("{} parts, none a picture", other.len()),
    }
}

#[test]
fn reads_pictures_in_the_text() {
    let image = read_picture(picture((2880, 1440), 0, &[]));
    assert_eq!((image.width, image.height), (914_400, 457_200));
    assert!(image.id.ends_with(".png"));
}

#[test]
fn shows_only_what_is_left_of_a_cropped_picture() {
    let image = read_picture(picture((2880, 1440), 1440, &[(0x102, 0x8000)]));
    assert_eq!((image.width, image.height), (457_200, 457_200));
    assert_eq!(image.crop.left, 50_000);
}

#[test]
fn a_picture_on_its_side_keeps_its_own_width() {
    let turned = picture((1440, 2880), 0, &[(4, 90 << 16)]);
    let mut doc = Doc::new();
    doc.data = turned;
    let place = [sprm(0x0855, &[1]), sprm(0x6A03, &[0; 4])].concat();
    doc.run("\u{1}", &place).end('\r', 0, &[]);
    let xml = common::part(&doc.build(), "word/document.xml");
    assert!(xml.contains(r#"<wp:extent cx="914400" cy="457200"/>"#));
    assert!(xml.contains(r#"rot="5400000""#));
}

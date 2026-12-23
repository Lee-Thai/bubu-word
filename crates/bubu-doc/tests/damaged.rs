//! Files that cannot be read, or not fully. None may bring the app down.

mod common;

use bubu_doc::{is_doc, to_docx, DocError};
use common::{pack, row, sprm, Doc, LINE};

fn sample() -> Doc {
    let mut doc = Doc::new();
    doc.data = vec![7; 200];
    doc.run("Chữ ", &sprm(0x0835, &[1]))
        .run("\u{1}", &sprm(0x6A03, &[0; 4]))
        .run("\u{13} PAGE \u{14}1\u{15}\u{8}", &sprm(0x0855, &[1]))
        .end('\r', 1, &sprm(0x2403, &[1]))
        .cell("ô")
        .cell("ô")
        .end(
            '\u{7}',
            0,
            &row(&[0, 1000, 2000], &[(0, LINE), (0x60, LINE)]),
        )
        .paragraph("Cuối");
    doc
}

#[test]
fn explains_why_a_file_cannot_be_read() {
    let error = |change: fn(&mut Doc)| {
        let mut doc = sample();
        change(&mut doc);
        to_docx(&doc.build()).unwrap_err()
    };
    assert_eq!(error(|d| d.flags = 0x0100), DocError::Encrypted);
    assert_eq!(error(|d| d.version = Some(0x68)), DocError::TooOld);
    assert_eq!(error(|d| d.signature = Some(0xA5DC)), DocError::TooOld);
    assert_eq!(error(|d| d.signature = Some(1)), DocError::Invalid);
    for other in [&b""[..], b"{\\rtf1 text}", b"PK\x03\x04"] {
        assert!(!is_doc(other));
        assert_eq!(to_docx(other).unwrap_err(), DocError::Invalid);
    }
    assert!(is_doc(&sample().build()));
}

#[test]
fn knows_newer_files_with_a_password() {
    let mut file = cfb::CompoundFile::create(std::io::Cursor::new(Vec::new())).unwrap();
    file.create_stream("/EncryptedPackage").unwrap();
    file.flush().unwrap();
    let bytes = file.into_inner().into_inner();
    assert_eq!(to_docx(&bytes).unwrap_err(), DocError::Encrypted);
}

#[test]
fn survives_cells_that_end_before_they_start() {
    let edges = row(&[0, 2000, 1000, 3000], &[(0, LINE), (0, LINE), (0, LINE)]);
    let doc = Doc::new()
        .cell("a")
        .cell("b")
        .cell("c")
        .end('\u{7}', 0, &edges)
        .paragraph("")
        .build();
    let xml = common::part(&doc, "word/document.xml");
    assert!(xml.contains("<w:t xml:space=\"preserve\">c</w:t>"));
    common::read(&doc);
}

#[test]
fn survives_files_that_were_cut_off() {
    let doc = sample().build();
    for length in (0..doc.len()).step_by(97) {
        let _ = to_docx(&doc[..length]);
    }
}

#[test]
fn survives_changed_bytes() {
    let (main, table) = sample().streams();
    // The same numbers every time, so that a failure can be repeated.
    let mut seed = 1u32;
    let mut next = |below: usize| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) as usize % below
    };
    for _ in 0..1500 {
        let (mut main, mut table) = (main.clone(), table.clone());
        for _ in 0..1 + next(4) {
            let value = [0, 1, 0x7F, 0x80, 0xFF, next(256) as u8][next(6)];
            match next(3) {
                0 => {
                    let at = next(table.len());
                    table[at] = value;
                }
                // The header, which says where everything is.
                1 => {
                    let at = 0x20 + next(900);
                    main[at] = value;
                }
                _ => {
                    let at = next(main.len());
                    main[at] = value;
                }
            }
        }
        let Ok(converted) = to_docx(&pack(&main, &table, &[7; 200])) else {
            continue;
        };
        bubu_docx::read_docx_bytes(&converted.docx).expect("still a valid .docx");
    }
}

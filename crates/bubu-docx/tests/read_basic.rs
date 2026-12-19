//! Tests build their own .docx in memory from fake data. No real documents are used.

use std::io::{Cursor, Write};

use bubu_docx::{read_docx_bytes, DocxError};
use bubu_docx_model::Block;
use zip::write::SimpleFileOptions;

/// Builds a minimal .docx archive containing only `word/document.xml`.
fn make_docx(body_xml: &str) -> Vec<u8> {
    let document = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body_xml}</w:body></w:document>"#
    );
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    zip.start_file("word/document.xml", SimpleFileOptions::default())
        .unwrap();
    zip.write_all(document.as_bytes()).unwrap();
    zip.finish().unwrap().into_inner()
}

fn paragraphs(bytes: &[u8]) -> Vec<bubu_docx_model::Paragraph> {
    read_docx_bytes(bytes)
        .unwrap()
        .blocks
        .into_iter()
        .map(|Block::Paragraph(p)| p)
        .collect()
}

#[test]
fn reads_vietnamese_text_in_order() {
    let bytes = make_docx(
        r#"<w:p><w:r><w:t>Cộng hòa xã hội chủ nghĩa Việt Nam</w:t></w:r></w:p>
           <w:p><w:r><w:t>Độc lập - Tự do - Hạnh phúc</w:t></w:r></w:p>"#,
    );
    let ps = paragraphs(&bytes);
    assert_eq!(ps.len(), 2);
    assert_eq!(ps[0].plain_text(), "Cộng hòa xã hội chủ nghĩa Việt Nam");
    assert_eq!(ps[1].plain_text(), "Độc lập - Tự do - Hạnh phúc");
}

#[test]
fn reads_bold_italic_underline() {
    let bytes = make_docx(
        r#"<w:p>
            <w:r><w:rPr><w:b/></w:rPr><w:t>đậm</w:t></w:r>
            <w:r><w:rPr><w:i/><w:u w:val="single"/></w:rPr><w:t>nghiêng gạch</w:t></w:r>
            <w:r><w:t>thường</w:t></w:r>
        </w:p>"#,
    );
    let runs = &paragraphs(&bytes)[0].runs;
    assert_eq!(runs.len(), 3);
    assert!(runs[0].bold && !runs[0].italic && !runs[0].underline);
    assert!(!runs[1].bold && runs[1].italic && runs[1].underline);
    assert!(!runs[2].bold && !runs[2].italic && !runs[2].underline);
}

#[test]
fn explicit_off_values_turn_formatting_off() {
    let bytes = make_docx(
        r#"<w:p><w:r><w:rPr><w:b w:val="0"/><w:u w:val="none"/></w:rPr><w:t>x</w:t></w:r></w:p>"#,
    );
    let run = &paragraphs(&bytes)[0].runs[0];
    assert!(!run.bold);
    assert!(!run.underline);
}

#[test]
fn keeps_empty_paragraphs_tabs_and_breaks() {
    let bytes = make_docx(
        r#"<w:p/><w:p><w:r><w:t xml:space="preserve">a </w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r></w:p>"#,
    );
    let ps = paragraphs(&bytes);
    assert_eq!(ps.len(), 2);
    assert!(ps[0].runs.is_empty());
    assert_eq!(ps[1].plain_text(), "a \tb\nc");
}

#[test]
fn rejects_non_zip_input() {
    assert!(matches!(
        read_docx_bytes(b"not a zip"),
        Err(DocxError::Zip(_))
    ));
}

#[test]
fn rejects_archive_without_document_part() {
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    zip.start_file("other.txt", SimpleFileOptions::default())
        .unwrap();
    zip.write_all(b"x").unwrap();
    let bytes = zip.finish().unwrap().into_inner();
    assert!(matches!(
        read_docx_bytes(&bytes),
        Err(DocxError::MissingDocumentPart)
    ));
}

//! Builds .docx files in memory from fake data. No real documents are used.
#![allow(dead_code)]

use std::io::{Cursor, Read, Write};

use bubu_docx_model::{Block, Document, Inline, Paragraph, Run};
use zip::write::SimpleFileOptions;

pub const NS: &str = r#"xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

#[derive(Default)]
pub struct Parts<'a> {
    pub body: &'a str,
    pub styles: Option<&'a str>,
    pub numbering: Option<&'a str>,
    pub theme: Option<&'a str>,
    pub settings: Option<&'a str>,
    /// More relationships of the main document.
    pub rels: &'a str,
    /// Extra files copied as they are.
    pub files: &'a [(&'a str, &'a str)],
}

pub fn zip_files(files: &[(String, String)]) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in files {
        zip.start_file(name.as_str(), SimpleFileOptions::default())
            .unwrap();
        zip.write_all(content.as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

pub fn build(parts: Parts) -> Vec<u8> {
    let mut files: Vec<(String, String)> = vec![
        ("[Content_Types].xml".into(), r#"<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>"#.into()),
        ("word/document.xml".into(), format!("<w:document {NS}><w:body>{}</w:body></w:document>", parts.body)),
    ];
    let mut rels = parts.rels.to_string();
    for (kind, content) in [
        (
            "styles",
            parts
                .styles
                .map(|s| format!("<w:styles {NS}>{s}</w:styles>")),
        ),
        (
            "numbering",
            parts
                .numbering
                .map(|s| format!("<w:numbering {NS}>{s}</w:numbering>")),
        ),
        ("theme", parts.theme.map(str::to_string)),
        ("settings", parts.settings.map(str::to_string)),
    ] {
        if let Some(content) = content {
            rels.push_str(&format!(
                r#"<Relationship Id="r-{kind}" Type="{REL}/{kind}" Target="{kind}.xml"/>"#
            ));
            files.push((format!("word/{kind}.xml"), content));
        }
    }
    files.push((
        "word/_rels/document.xml.rels".into(),
        format!(r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{rels}</Relationships>"#),
    ));
    files.extend(
        parts
            .files
            .iter()
            .map(|(n, c)| (n.to_string(), c.to_string())),
    );
    zip_files(&files)
}

pub fn body(xml: &str) -> Vec<u8> {
    build(Parts {
        body: xml,
        ..Parts::default()
    })
}

pub fn part(bytes: &[u8], name: &str) -> String {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut out = String::new();
    zip.by_name(name).unwrap().read_to_string(&mut out).unwrap();
    out
}

pub fn paragraphs(doc: &Document) -> Vec<&Paragraph> {
    doc.blocks
        .iter()
        .filter_map(|b| match b {
            Block::Paragraph(p) => Some(p),
            _ => None,
        })
        .collect()
}

pub fn runs(p: &Paragraph) -> Vec<&Run> {
    p.content
        .iter()
        .filter_map(|i| match i {
            Inline::Text(r) => Some(r),
            _ => None,
        })
        .collect()
}

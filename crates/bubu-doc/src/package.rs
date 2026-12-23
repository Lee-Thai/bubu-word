//! Puts the parts of a .docx package together.

use std::io::{Cursor, Write};

use zip::write::SimpleFileOptions;
use zip::ZipWriter;

use crate::props::escape;

pub const W_NS: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPE: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml";
const PICTURE_TYPES: &[(&str, &str)] = &[
    ("png", "image/png"),
    ("jpeg", "image/jpeg"),
    ("bmp", "image/bmp"),
    ("tiff", "image/tiff"),
    ("emf", "image/x-emf"),
    ("wmf", "image/x-wmf"),
];

/// A part with text, and what it refers to.
pub struct Part {
    pub name: String,
    kind: &'static str,
    /// Kind, target and whether that is outside of the package.
    links: Vec<(&'static str, String, bool)>,
    pub xml: String,
}

impl Part {
    pub fn new(name: &str, kind: &'static str) -> Part {
        Part {
            name: name.into(),
            kind,
            links: vec![],
            xml: String::new(),
        }
    }

    /// Returns the id for a relationship to `target`.
    pub fn link(&mut self, kind: &'static str, target: &str, outside: bool) -> String {
        let found = self.links.iter().position(|(_, t, _)| t == target);
        let index = found.unwrap_or_else(|| {
            self.links.push((kind, target.into(), outside));
            self.links.len() - 1
        });
        format!("rId{}", index + 1)
    }

    fn links_xml(&self) -> String {
        let links = (1..).zip(&self.links).map(|(n, (kind, target, outside))| {
            let mode = if *outside {
                r#" TargetMode="External""#
            } else {
                ""
            };
            let target = escape(target);
            format!(r#"<Relationship Id="rId{n}" Type="{REL}/{kind}" Target="{target}"{mode}/>"#)
        });
        relationships(&links.collect::<String>())
    }
}

fn relationships(content: &str) -> String {
    format!(
        r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{content}</Relationships>"#
    )
}

/// The namespaces the content of all parts may use.
pub fn namespaces() -> String {
    format!(
        r#"xmlns:w="{W_NS}" xmlns:r="{REL}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office""#
    )
}

/// `pictures` are names and contents. The first part is the main one.
pub fn write(parts: &[Part], pictures: &[(String, Vec<u8>)]) -> Vec<u8> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let mut add = |name: &str, content: &[u8]| {
        zip.start_file(name, SimpleFileOptions::default())
            .and_then(|_| Ok(zip.write_all(content)?))
            .expect("writing to memory cannot fail");
    };
    let pictures_types: String = PICTURE_TYPES
        .iter()
        .map(|(ending, kind)| format!(r#"<Default Extension="{ending}" ContentType="{kind}"/>"#))
        .collect();
    let types: String = parts
        .iter()
        .map(|p| {
            format!(
                r#"<Override PartName="/word/{}" ContentType="{TYPE}.{}+xml"/>"#,
                p.name, p.kind
            )
        })
        .collect();
    let xml = |content: &str| {
        format!("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n{content}")
            .into_bytes()
    };
    add(
        "[Content_Types].xml",
        &xml(&format!(
            r#"<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>{pictures_types}{types}</Types>"#
        )),
    );
    let root = format!(
        r#"<Relationship Id="rId1" Type="{REL}/officeDocument" Target="word/{}"/>"#,
        parts[0].name
    );
    add("_rels/.rels", &xml(&relationships(&root)));
    for part in parts {
        add(&format!("word/{}", part.name), &xml(&part.xml));
        if !part.links.is_empty() {
            let name = format!("word/_rels/{}.rels", part.name);
            add(&name, &xml(&part.links_xml()));
        }
    }
    for (name, content) in pictures {
        add(&format!("word/{name}"), content);
    }
    zip.finish()
        .expect("writing to memory cannot fail")
        .into_inner()
}

//! Access to the parts of a .docx zip archive.

use std::io::{Cursor, Read, Write};

use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

use crate::xml::{self, Element, Node};
use crate::DocxError;

/// Upper bound for one XML part, so a zip bomb cannot exhaust memory.
const MAX_PART_SIZE: u64 = 256 * 1024 * 1024;
const REL_BASE: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL_NS: &str = "http://schemas.openxmlformats.org/package/2006/relationships";

pub struct Package<'a> {
    archive: ZipArchive<Cursor<&'a [u8]>>,
    /// Parts to replace or add, in order.
    changes: Vec<(String, Vec<u8>)>,
}

impl<'a> Package<'a> {
    pub fn open(bytes: &'a [u8]) -> Result<Self, DocxError> {
        Ok(Package {
            archive: ZipArchive::new(Cursor::new(bytes))?,
            changes: Vec::new(),
        })
    }

    pub fn part(&mut self, name: &str) -> Result<Option<Element>, DocxError> {
        if let Some((_, content)) = self.changes.iter().find(|(n, _)| n == name) {
            return xml::parse(&String::from_utf8_lossy(content)).map(Some);
        }
        let file = match self.archive.by_name(name) {
            Ok(f) => f,
            Err(zip::result::ZipError::FileNotFound) => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        let mut content = String::new();
        file.take(MAX_PART_SIZE + 1).read_to_string(&mut content)?;
        if content.len() as u64 > MAX_PART_SIZE {
            return Err(DocxError::TooLarge);
        }
        xml::parse(&content).map(Some)
    }

    pub fn set_part(&mut self, name: &str, root: &Element) {
        let content = format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n{}",
            root.to_xml()
        );
        self.set_bytes(name, content.into_bytes());
    }

    pub fn set_bytes(&mut self, name: &str, content: Vec<u8>) {
        self.changes.retain(|(n, _)| n != name);
        self.changes.push((name.to_string(), content));
    }

    /// Content of any part, up to `limit` bytes.
    pub fn bytes(&mut self, name: &str, limit: u64) -> Result<Option<Vec<u8>>, DocxError> {
        let file = match self.archive.by_name(name) {
            Ok(f) => f,
            Err(zip::result::ZipError::FileNotFound) => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        let mut content = Vec::new();
        file.take(limit).read_to_end(&mut content)?;
        Ok(Some(content))
    }

    pub fn contains(&self, name: &str) -> bool {
        self.archive.index_for_name(name).is_some()
    }

    /// Whether the part came in with a change.
    pub fn is_added(&self, name: &str) -> bool {
        self.changes.iter().any(|(n, _)| n == name)
    }

    /// Path of the main document part. Usually, but not always, `word/document.xml`.
    pub fn document_path(&mut self) -> Result<String, DocxError> {
        let target = self.part("_rels/.rels")?.and_then(|rels| {
            let rel = find_relationship(&rels, "officeDocument")?;
            Some(resolve("", rel.attr("Target")?))
        });
        Ok(target.unwrap_or_else(|| "word/document.xml".to_string()))
    }

    /// Path of a part the main document refers to, such as `styles`.
    pub fn related_path(
        &mut self,
        document: &str,
        kind: &str,
    ) -> Result<Option<String>, DocxError> {
        let rels = self.part(&rels_path(document))?;
        Ok(rels.and_then(|rels| {
            let rel = find_relationship(&rels, kind)?;
            Some(resolve(folder(document), rel.attr("Target")?))
        }))
    }

    /// Registers a new XML part next to the main document and returns its path.
    pub fn add_related_part(&mut self, document: &str, kind: &str) -> Result<String, DocxError> {
        let path = resolve(folder(document), &format!("{kind}.xml"));
        self.add_part(document, kind, &path)?;
        Ok(path)
    }

    /// Registers a new XML part and returns the id of its relationship.
    pub fn add_part(
        &mut self,
        document: &str,
        kind: &str,
        path: &str,
    ) -> Result<String, DocxError> {
        let id = self.add_relationship(document, kind, path)?;

        let mut types = self
            .part("[Content_Types].xml")?
            .ok_or(DocxError::MissingDocumentPart)?;
        types.children.push(element(
            "Override",
            &[
                ("PartName", &format!("/{path}")),
                (
                    "ContentType",
                    &format!(
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.{kind}+xml"
                    ),
                ),
            ],
        ));
        self.set_part("[Content_Types].xml", &types);
        Ok(id)
    }

    /// A path next to the main document that is still free, such as `word/header3.xml`.
    pub fn free_path(&self, document: &str, kind: &str) -> String {
        (1..)
            .map(|n| resolve(folder(document), &format!("{kind}{n}.xml")))
            .find(|path| !self.contains(path) && !self.is_added(path))
            .expect("there are more numbers than files")
    }

    /// Gives a new part the relationships of the one it is a copy of, so that raw XML in it
    /// still finds what it refers to.
    pub fn copy_relationships(&mut self, from: &str, to: &str) -> Result<(), DocxError> {
        if let Some(rels) = self.part(&rels_path(from))? {
            self.set_part(&rels_path(to), &rels);
        }
        Ok(())
    }

    /// Path of the part a relationship of the main document leads to.
    pub fn target(&mut self, document: &str, id: &str) -> Result<Option<String>, DocxError> {
        let rels = self.part(&rels_path(document))?;
        Ok(rels.and_then(|rels| {
            let rel = rels.elements().find(|r| r.attr("Id") == Some(id))?;
            if rel.attr("TargetMode") == Some("External") {
                return None;
            }
            Some(resolve(folder(document), rel.attr("Target")?))
        }))
    }

    /// Adds a relationship to a part of the package and returns its id.
    pub fn add_relationship(
        &mut self,
        document: &str,
        kind: &str,
        path: &str,
    ) -> Result<String, DocxError> {
        // A path from the root of the package works from any folder.
        let target = match path.strip_prefix(&format!("{}/", folder(document))) {
            Some(relative) => relative.to_string(),
            None => format!("/{path}"),
        };
        self.push_relationship(document, kind, &target, false)
    }

    /// Adds the address of a link and returns its id.
    pub fn add_link(&mut self, document: &str, url: &str) -> Result<String, DocxError> {
        self.push_relationship(document, "hyperlink", url, true)
    }

    fn push_relationship(
        &mut self,
        document: &str,
        kind: &str,
        target: &str,
        external: bool,
    ) -> Result<String, DocxError> {
        let rels_name = rels_path(document);
        let mut rels = self.part(&rels_name)?.unwrap_or_else(|| Element {
            name: "Relationships".into(),
            attrs: vec![("xmlns".into(), REL_NS.into())],
            children: vec![],
        });
        let mut n = rels.children.len() + 1;
        while rels
            .elements()
            .any(|r| r.attr("Id") == Some(&format!("rIdBubu{n}")))
        {
            n += 1;
        }
        let id = format!("rIdBubu{n}");
        let kind = format!("{REL_BASE}/{kind}");
        let mut attrs = vec![("Id", id.as_str()), ("Type", &kind), ("Target", target)];
        if external {
            attrs.push(("TargetMode", "External"));
        }
        rels.children.push(element("Relationship", &attrs));
        self.set_part(&rels_name, &rels);
        Ok(id)
    }

    /// Pictures the main document refers to, as (relationship id, path).
    pub fn images(&mut self, document: &str) -> Result<Vec<(String, String)>, DocxError> {
        let Some(rels) = self.part(&rels_path(document))? else {
            return Ok(vec![]);
        };
        Ok(rels
            .elements()
            .filter(|r| r.attr("Type").is_some_and(|t| t.ends_with("/image")))
            .filter(|r| r.attr("TargetMode") != Some("External"))
            .filter_map(|r| {
                let path = resolve(folder(document), r.attr("Target")?);
                Some((r.attr("Id")?.to_string(), path))
            })
            .collect())
    }

    /// Addresses the main document links to, as (relationship id, url).
    pub fn links(&mut self, document: &str) -> Result<Vec<(String, String)>, DocxError> {
        let rels = self.part(&rels_path(document))?;
        Ok(rels
            .iter()
            .flat_map(Element::elements)
            .filter(|r| r.attr("Type").is_some_and(|t| t.ends_with("/hyperlink")))
            .filter(|r| r.attr("TargetMode") == Some("External"))
            .filter_map(|r| Some((r.attr("Id")?.to_string(), r.attr("Target")?.to_string())))
            .collect())
    }

    /// Stores a picture, refers to it from the main document and returns the id.
    pub fn add_image(
        &mut self,
        document: &str,
        path: &str,
        mime: &str,
        content: Vec<u8>,
    ) -> Result<String, DocxError> {
        self.set_bytes(path, content);
        let extension = path.rsplit('.').next().unwrap_or_default();
        let mut types = self
            .part("[Content_Types].xml")?
            .ok_or(DocxError::MissingDocumentPart)?;
        let known = types.elements().any(|e| {
            e.name == "Default"
                && e.attr("Extension")
                    .is_some_and(|x| x.eq_ignore_ascii_case(extension))
        });
        if !known {
            // Defaults come before overrides.
            types.children.insert(
                0,
                element(
                    "Default",
                    &[("Extension", extension), ("ContentType", mime)],
                ),
            );
            self.set_part("[Content_Types].xml", &types);
        }
        self.add_relationship(document, "image", path)
    }

    /// Writes a new archive. Unchanged parts are copied byte for byte.
    pub fn finish(mut self) -> Result<Vec<u8>, DocxError> {
        let mut out = ZipWriter::new(Cursor::new(Vec::new()));
        let options =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        for i in 0..self.archive.len() {
            let file = self.archive.by_index_raw(i)?;
            let name = file.name().to_string();
            match self.changes.iter().position(|(n, _)| *n == name) {
                Some(at) => {
                    let (_, content) = self.changes.remove(at);
                    out.start_file(name, options)?;
                    out.write_all(&content)?;
                }
                None => out.raw_copy_file(file)?,
            }
        }
        for (name, content) in self.changes {
            out.start_file(name, options)?;
            out.write_all(&content)?;
        }
        Ok(out.finish()?.into_inner())
    }
}

fn element(name: &str, attrs: &[(&str, &str)]) -> Node {
    Node::Element(Element {
        name: name.into(),
        attrs: attrs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect(),
        children: vec![],
    })
}

fn find_relationship<'e>(rels: &'e Element, kind: &str) -> Option<&'e Element> {
    let suffix = format!("/{kind}");
    rels.elements()
        .find(|r| r.attr("Type").is_some_and(|t| t.ends_with(&suffix)))
}

fn folder(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(dir, _)| dir)
}

fn rels_path(document: &str) -> String {
    let file = document.rsplit('/').next().unwrap_or(document);
    resolve(folder(document), &format!("_rels/{file}.rels"))
}

/// Resolves a relationship target against the folder of its source part.
fn resolve(base: &str, target: &str) -> String {
    if let Some(absolute) = target.strip_prefix('/') {
        return absolute.to_string();
    }
    let mut parts: Vec<&str> = base.split('/').filter(|p| !p.is_empty()).collect();
    for segment in target.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            s => parts.push(s),
        }
    }
    parts.join("/")
}

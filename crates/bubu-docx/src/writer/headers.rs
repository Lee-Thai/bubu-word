use std::collections::BTreeMap;

use bubu_docx_model::{Block, Document, HeaderFooter, OpaqueKind, PageSetup, Section};

use super::body::write_blocks;
use super::images::{Images, Pictures};
use super::links::Links;
use super::sections::{self, Reference};
use super::toc::Tocs;
use super::Parts;
use crate::package::Package;
use crate::reader::headers::{Headers, REGIONS};
use crate::template::W_NS;
use crate::xml::{Element, Node};
use crate::DocxError;

/// Writes the headers and footers that differ from those in the package. All others keep
/// their bytes. Returns the properties of every section, in order.
pub fn write_sections(
    package: &mut Package,
    document: &str,
    root: &Element,
    doc: &Document,
    stored: &Headers,
    images: &Images,
) -> Result<Vec<String>, DocxError> {
    let last = Section {
        page: doc.page,
        headers: doc.headers.clone(),
    };
    let breaks = doc.blocks.iter().filter_map(|b| match b {
        Block::Opaque(o) if o.kind == OpaqueKind::Section => {
            Some((o.xml.as_str(), o.section.as_deref()))
        }
        _ => None,
    });
    let base = root.child("w:body").and_then(|b| b.child("w:sectPr"));
    let base = base.map(Element::to_xml);
    let mut all: Vec<(&str, Option<&Section>)> = breaks.collect();
    all.push((base.as_deref().unwrap_or_default(), Some(&last)));

    let mut writer = Writer {
        package,
        document,
        root,
        stored,
        images,
        written: BTreeMap::new(),
    };
    let mut wanted = Vec::new();
    let mut seen = Vec::new();
    for (_, section) in &all {
        let mut own = Vec::new();
        for header in section.iter().flat_map(|s| &s.headers) {
            let place = (header.region, header.pages);
            // An empty one still hides the one that would be taken over.
            if header.part.is_none() && is_empty(&header.blocks) && !seen.contains(&place) {
                continue;
            }
            seen.push(place);
            own.push(Reference {
                region: header.region,
                pages: header.pages,
                id: writer.write(header)?,
            });
        }
        wanted.push(own);
    }

    // From the last one on, because new sections look like the one after them.
    let mut found: Vec<String> = Vec::new();
    for (&(xml, section), wanted) in all.iter().zip(&wanted).rev() {
        let is_last = found.is_empty();
        let base = match found.last() {
            Some(next) if xml.is_empty() => sections::copy(next),
            _ => xml.to_string(),
        };
        found.push(match section {
            // Files without any section properties stay that way.
            Some(s) if is_last && xml.is_empty() => {
                let new = s.page != PageSetup::default() || !wanted.is_empty() || all.len() > 1;
                let base = if new { "<w:sectPr/>" } else { "" };
                sections::update(base, &s.page, wanted, |_| false)
            }
            Some(s) => {
                let is_known = |id: &str| stored.paths.contains_key(id);
                sections::update(&base, &s.page, wanted, is_known)
            }
            None => base,
        });
    }
    found.reverse();
    Ok(found)
}

struct Writer<'w, 'p> {
    package: &'w mut Package<'p>,
    document: &'w str,
    root: &'w Element,
    stored: &'w Headers,
    images: &'w Images,
    /// What the parts of the package hold by now.
    written: BTreeMap<String, &'w [Block]>,
}

impl<'w> Writer<'w, '_> {
    /// Writes a header, unless it is there already. Returns the id of its relationship.
    fn write(&mut self, header: &'w HeaderFooter) -> Result<String, DocxError> {
        let part = header.part.as_ref();
        // Only what the document refers to, whatever the editor says.
        let old = part.and_then(|part| self.stored.blocks.get_key_value(part));
        if let Some((path, blocks)) = old {
            let taken = self.written.get(path);
            if taken.is_none_or(|written| *written == header.blocks) {
                if taken.is_none() && *blocks != header.blocks {
                    write(self.package, path, self.root, header, self.images)?;
                }
                self.written.insert(path.clone(), &header.blocks);
                let mut ids = self.stored.paths.iter();
                let id = ids.find(|(_, p)| *p == path).map(|(id, _)| id.clone());
                return Ok(id.expect("paths come from relationships"));
            }
        }
        let (.., kind) = REGIONS
            .into_iter()
            .find(|r| r.0 == header.region)
            .expect("every region is listed");
        let path = self.package.free_path(self.document, kind);
        if let Some((old, _)) = old {
            self.package.copy_relationships(old, &path)?;
        }
        write(self.package, &path, self.root, header, self.images)?;
        self.package.add_part(self.document, kind, &path)
    }
}

fn is_empty(blocks: &[Block]) -> bool {
    blocks.iter().all(
        |b| matches!(b, Block::Paragraph(p) if p.content.is_empty() && p.props.borders.is_none()),
    )
}

fn write(
    package: &mut Package,
    path: &str,
    document: &Element,
    header: &HeaderFooter,
    images: &Images,
) -> Result<(), DocxError> {
    let name = match header.region {
        bubu_docx_model::Region::Header => "w:hdr",
        bubu_docx_model::Region::Footer => "w:ftr",
    };
    let mut root = package.part(path)?.unwrap_or_else(|| Element {
        name: name.into(),
        attrs: vec![("xmlns:w".into(), W_NS.into())],
        children: vec![],
    });
    add_namespaces(&mut root, document);
    let mut parts = Parts {
        pictures: Pictures::new(package, path, &root, &header.blocks, images)?,
        links: Links::new(package, path, &header.blocks)?,
        sections: vec![].into_iter(),
        tocs: Tocs::default(),
    };
    let mut xml = write_blocks(&header.blocks, &mut parts);
    if !matches!(header.blocks.last(), Some(Block::Paragraph(_))) {
        xml.push_str("<w:p/>");
    }
    root.children = vec![Node::Raw(xml)];
    package.set_part(path, &root);
    // Raw XML came back from the editor: never save a file that cannot be opened again.
    package.part(path)?;
    Ok(())
}

/// Declares what `from` declares. Pictures copied between the text and a header bring
/// markup that relies on it.
pub fn add_namespaces(to: &mut Element, from: &Element) {
    for (name, value) in &from.attrs {
        if name.starts_with("xmlns:") && to.attr(name).is_none() {
            to.attrs.push((name.clone(), value.clone()));
        }
    }
}

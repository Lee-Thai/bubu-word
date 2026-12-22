use bubu_docx_model::{Block, Document, HeaderFooter};

use super::body::write_blocks;
use super::images::{Images, Pictures};
use super::links::Links;
use super::sections::Sections;
use super::toc::Tocs;
use super::Parts;
use crate::package::Package;
use crate::reader::headers::{Stored, PAGES, REGIONS};
use crate::template::W_NS;
use crate::xml::{Element, Node};
use crate::DocxError;

/// Writes the headers and footers that differ from those in the package. All others keep
/// their bytes. Returns the references to new ones, for the first section.
pub fn write_headers(
    package: &mut Package,
    document: &str,
    root: &Element,
    doc: &Document,
    stored: &[Stored],
    images: &Images,
) -> Result<Vec<(&'static str, &'static str, String)>, DocxError> {
    let mut references = Vec::new();
    for header in &doc.headers {
        let same_place =
            |s: &&Stored| (s.content.region, s.content.pages) == (header.region, header.pages);
        if let Some(old) = stored.iter().find(same_place) {
            if old.content != *header {
                write(package, &old.path, root, header, images)?;
            }
            continue;
        }
        if is_empty(&header.blocks) {
            continue;
        }
        let (_, reference, kind) = REGIONS
            .into_iter()
            .find(|r| r.0 == header.region)
            .expect("every region is listed");
        let (_, pages) = PAGES
            .into_iter()
            .find(|p| p.0 == header.pages)
            .expect("every kind of page is listed");
        let path = package.free_path(document, kind);
        write(package, &path, root, header, images)?;
        references.push((reference, pages, package.add_part(document, kind, &path)?));
    }
    Ok(references)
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
        sections: Sections::unchanged(),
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

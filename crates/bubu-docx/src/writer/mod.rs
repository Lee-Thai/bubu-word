//! Writes the document model into an existing .docx package.

mod body;
mod headers;
mod images;
mod links;
mod numbering;
mod props;
mod sections;
mod styles;
mod table;
mod toc;

use bubu_docx_model::{Block, Document};

pub use images::Images;

use crate::package::Package;
use crate::reader::headers::read_page;
use crate::reader::{stored_headers, stored_tocs};
use crate::xml::{Element, Node};
use crate::DocxError;

/// What the body refers to in other parts of the package.
struct Parts {
    pictures: images::Pictures,
    links: links::Links,
    sections: sections::Sections,
    tocs: toc::Tocs,
}

/// Writes `doc` into a copy of `base`, the package the document was opened from.
///
/// Only the body, changed headers and any new styles or lists are replaced. Images,
/// settings and everything else in the package are copied unchanged.
pub fn write_docx_bytes(doc: &Document, base: &[u8]) -> Result<Vec<u8>, DocxError> {
    write_docx_with_images(doc, base, &Images::new())
}

/// Same, with pictures that were added since the package was opened.
pub fn write_docx_with_images(
    doc: &Document,
    base: &[u8],
    images: &Images,
) -> Result<Vec<u8>, DocxError> {
    let mut package = Package::open(base)?;
    let path = package.document_path()?;
    let mut root = package.part(&path)?.ok_or(DocxError::MissingDocumentPart)?;
    let body = root.child("w:body").ok_or(DocxError::MissingDocumentPart)?;
    let old_page = read_page(body);
    let stored = stored_headers(&mut package, &path, body)?;
    let has_toc = doc.blocks.iter().any(|b| matches!(b, Block::Toc(_)));
    let stored_tocs = match has_toc {
        true => stored_tocs(&mut package, &path, body)?,
        false => vec![],
    };
    let references = headers::write_headers(&mut package, &path, &root, doc, &stored, images)?;
    for header in &stored {
        if let Some(part) = package.part(&header.path)? {
            headers::add_namespaces(&mut root, &part);
        }
    }
    let mut parts = Parts {
        pictures: images::Pictures::new(&mut package, &path, &root, &doc.blocks, images)?,
        links: links::Links::new(&mut package, &path, &doc.blocks)?,
        sections: sections::Sections::new(old_page, doc.page, references),
        tocs: toc::Tocs::new(doc, stored_tocs),
    };
    let body = root
        .children
        .iter_mut()
        .find_map(|n| match n {
            Node::Element(e) if e.name == "w:body" => Some(e),
            _ => None,
        })
        .ok_or(DocxError::MissingDocumentPart)?;

    let last_section = body.child("w:sectPr").map(Element::to_xml);
    let mut xml = body::write_blocks(&doc.blocks, &mut parts);
    xml.push_str(&parts.sections.last(last_section));
    body.children = vec![Node::Raw(xml)];
    package.set_part(&path, &root);
    // Raw XML came back from the editor: never save a file that cannot be opened again.
    package.part(&path)?;

    styles::add_missing_styles(&mut package, &path, doc)?;
    numbering::add_new_lists(&mut package, &path, doc)?;
    package.finish()
}

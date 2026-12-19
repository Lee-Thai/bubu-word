//! Writes the document model into an existing .docx package.

mod body;
mod images;
mod links;
mod numbering;
mod props;
mod styles;
mod table;

use bubu_docx_model::Document;

pub use images::Images;

use crate::package::Package;
use crate::xml::{Element, Node};
use crate::DocxError;

/// What the body refers to in other parts of the package.
struct Parts {
    pictures: images::Pictures,
    links: links::Links,
}

/// Writes `doc` into a copy of `base`, the package the document was opened from.
///
/// Only the body, and any new styles or lists, are replaced. Headers, images, settings
/// and everything else in the package are copied unchanged.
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
    let mut parts = Parts {
        pictures: images::Pictures::new(&mut package, &path, &root, doc, images)?,
        links: links::Links::new(&mut package, &path, doc)?,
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
    xml.push_str(&last_section.unwrap_or_default());
    body.children = vec![Node::Raw(xml)];
    package.set_part(&path, &root);
    // Raw XML came back from the editor: never save a file that cannot be opened again.
    package.part(&path)?;

    styles::add_missing_styles(&mut package, &path, doc)?;
    numbering::add_new_lists(&mut package, &path, doc)?;
    package.finish()
}

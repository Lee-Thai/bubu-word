//! Turns a .docx package into the document model.

mod body;
mod numbering;
mod props;
mod styles;
mod table;
mod table_styles;

use bubu_docx_model::{Document, PageSetup};

use crate::package::Package;
use crate::xml::Element;
use crate::DocxError;

/// Reads a .docx file from memory.
pub fn read_docx_bytes(bytes: &[u8]) -> Result<Document, DocxError> {
    let mut package = Package::open(bytes)?;
    let path = package.document_path()?;
    let root = package.part(&path)?.ok_or(DocxError::MissingDocumentPart)?;
    let body = root.child("w:body").ok_or(DocxError::MissingDocumentPart)?;

    let theme = related(&mut package, &path, "theme")?;
    let fonts = props::ThemeFonts::read(theme.as_ref());
    let styles_part = related(&mut package, &path, "styles")?;
    let numbering_part = related(&mut package, &path, "numbering")?;
    let settings = related(&mut package, &path, "settings")?;

    Ok(Document {
        blocks: body::read_blocks(body, &fonts),
        styles: styles::read_styles(styles_part.as_ref(), &fonts),
        table_styles: table_styles::read_table_styles(styles_part.as_ref(), &fonts),
        numbering: numbering::read_numbering(numbering_part.as_ref()),
        page: body.child("w:sectPr").map(read_page).unwrap_or_default(),
        tables_outdented: table::tables_outdented(settings.as_ref()),
    })
}

fn related(
    package: &mut Package,
    document: &str,
    kind: &str,
) -> Result<Option<Element>, DocxError> {
    match package.related_path(document, kind)? {
        Some(path) => package.part(&path),
        None => Ok(None),
    }
}

fn read_page(section: &Element) -> PageSetup {
    let default = PageSetup::default();
    let get = |element: &str, attr: &str, fallback: u32| {
        section
            .child(element)
            .and_then(|e| props::int(e.attr(attr)))
            // A negative margin only tells Word how headers overlap the text.
            .map(i32::unsigned_abs)
            .unwrap_or(fallback)
    };
    PageSetup {
        width: get("w:pgSz", "w:w", default.width).max(1440),
        height: get("w:pgSz", "w:h", default.height).max(1440),
        margin_top: get("w:pgMar", "w:top", default.margin_top),
        margin_right: get("w:pgMar", "w:right", default.margin_right),
        margin_bottom: get("w:pgMar", "w:bottom", default.margin_bottom),
        margin_left: get("w:pgMar", "w:left", default.margin_left),
    }
}

//! Turns a .docx package into the document model.

mod body;
mod numbering;
mod props;
mod styles;
mod table;
mod table_styles;

use bubu_docx_model::{Document, PageSetup};

use crate::image_file::ImageFormat;
use crate::package::Package;
use crate::xml::Element;
use crate::DocxError;

/// Upper bound for one picture, so a zip bomb cannot exhaust memory.
const MAX_IMAGE_SIZE: u64 = 256 * 1024 * 1024;

/// What the readers of the body need to know about the rest of the package.
pub struct Context {
    pub fonts: props::ThemeFonts,
    /// Pictures the editor can show, as (relationship id, path).
    pub images: Vec<(String, String)>,
    /// Addresses of links, as (relationship id, url).
    pub links: Vec<(String, String)>,
}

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

    let context = Context {
        images: shown_images(&mut package, &path)?,
        links: package.links(&path)?,
        fonts,
    };
    let fonts = &context.fonts;

    Ok(Document {
        blocks: body::read_blocks(body, &context),
        styles: styles::read_styles(styles_part.as_ref(), fonts),
        table_styles: table_styles::read_table_styles(styles_part.as_ref(), fonts),
        numbering: numbering::read_numbering(numbering_part.as_ref()),
        page: body.child("w:sectPr").map(read_page).unwrap_or_default(),
        tables_outdented: table::tables_outdented(settings.as_ref()),
        spacing_added: props::spacing_added(settings.as_ref()),
    })
}

/// Metafiles and other formats webviews cannot draw are left out.
fn shown_images(package: &mut Package, path: &str) -> Result<Vec<(String, String)>, DocxError> {
    let mut shown = Vec::new();
    for (id, image) in package.images(path)? {
        let head = package.bytes(&image, 16)?.unwrap_or_default();
        if ImageFormat::detect(&head).is_some() {
            shown.push((id, image));
        }
    }
    Ok(shown)
}

/// The data of a picture inside a package. Other parts are never returned.
pub fn read_image(bytes: &[u8], id: &str) -> Result<Option<Vec<u8>>, DocxError> {
    let data = Package::open(bytes)?.bytes(id, MAX_IMAGE_SIZE)?;
    Ok(data.filter(|d| ImageFormat::detect(d).is_some()))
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

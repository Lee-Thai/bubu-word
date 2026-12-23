//! Turns a .docx package into the document model.

mod body;
mod field;
pub mod headers;
mod numbering;
mod props;
mod styles;
mod table;
mod table_styles;
pub mod toc;

use bubu_docx_model::Document;

use crate::image_file::ImageFormat;
use crate::package::Package;
use crate::xml::Element;
use crate::DocxError;

/// Upper bound for one picture, so a zip bomb cannot exhaust memory.
const MAX_IMAGE_SIZE: u64 = 256 * 1024 * 1024;

/// What the readers of the body need to know about the rest of the package.
pub struct Context<'a> {
    pub fonts: &'a props::ThemeFonts,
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

    let headers = headers::read_headers(&mut package, &path, body, &fonts)?;
    let context = part_context(&mut package, &path, &fonts)?;

    Ok(Document {
        blocks: body::read_blocks(body, &context),
        styles: styles::read_styles(styles_part.as_ref(), &fonts),
        table_styles: table_styles::read_table_styles(styles_part.as_ref(), &fonts),
        numbering: numbering::read_numbering(numbering_part.as_ref(), &fonts),
        page: headers::read_page(body),
        headers: headers.into_iter().map(|h| h.content).collect(),
        even_and_odd: settings
            .as_ref()
            .and_then(|s| s.child("w:evenAndOddHeaders"))
            .is_some_and(|e| props::is_on(e.val())),
        tables_outdented: table::tables_outdented(settings.as_ref()),
        default_tab: props::default_tab(settings.as_ref()),
        spacing_added: props::spacing_added(settings.as_ref()),
    })
}

/// Every part has pictures and links of its own.
fn part_context<'a>(
    package: &mut Package,
    path: &str,
    fonts: &'a props::ThemeFonts,
) -> Result<Context<'a>, DocxError> {
    Ok(Context {
        images: shown_images(package, path)?,
        links: package.links(path)?,
        fonts,
    })
}

/// What the writer compares with, to leave unchanged headers alone.
pub fn stored_headers(
    package: &mut Package,
    document: &str,
    body: &Element,
) -> Result<Vec<headers::Stored>, DocxError> {
    let theme = related(package, document, "theme")?;
    let fonts = props::ThemeFonts::read(theme.as_ref());
    headers::read_headers(package, document, body, &fonts)
}

/// What the writer compares with, to write unchanged tables of contents as they were.
pub fn stored_tocs(
    package: &mut Package,
    document: &str,
    body: &Element,
) -> Result<Vec<toc::Stored>, DocxError> {
    let theme = related(package, document, "theme")?;
    let fonts = props::ThemeFonts::read(theme.as_ref());
    let context = part_context(package, document, &fonts)?;
    Ok(toc::stored(body, &context))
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

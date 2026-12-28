//! Turns a .docx package into the document model.

mod body;
mod field;
pub mod headers;
mod numbering;
pub mod props;
mod shapes;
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
    pub theme: &'a props::Theme,
    /// Pictures the editor can show, as (relationship id, path).
    pub images: Vec<(String, String)>,
    /// Addresses of links, as (relationship id, url).
    pub links: Vec<(String, String)>,
    /// What sections refer to. Only the text of the document has any.
    pub headers: headers::Headers,
}

/// Reads a .docx file from memory.
pub fn read_docx_bytes(bytes: &[u8]) -> Result<Document, DocxError> {
    let mut package = Package::open(bytes)?;
    let path = package.document_path()?;
    let root = package.part(&path)?.ok_or(DocxError::MissingDocumentPart)?;
    let body = root.child("w:body").ok_or(DocxError::MissingDocumentPart)?;

    let theme = related(&mut package, &path, "theme")?;
    let theme = props::Theme::read(theme.as_ref());
    let styles_part = related(&mut package, &path, "styles")?;
    let numbering_part = related(&mut package, &path, "numbering")?;
    let settings = related(&mut package, &path, "settings")?;

    let headers = headers::read_headers(&mut package, &path, body, &theme)?;
    let last = headers::read_last_section(body, &headers);
    let context = Context {
        headers,
        ..part_context(&mut package, &path, &theme)?
    };

    Ok(Document {
        blocks: body::read_blocks(body, &context),
        styles: styles::read_styles(styles_part.as_ref(), &theme),
        table_styles: table_styles::read_table_styles(styles_part.as_ref(), &theme),
        numbering: numbering::read_numbering(numbering_part.as_ref(), &theme),
        page: last.page,
        headers: last.headers,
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
    theme: &'a props::Theme,
) -> Result<Context<'a>, DocxError> {
    Ok(Context {
        images: shown_images(package, path)?,
        links: package.links(path)?,
        headers: headers::Headers::default(),
        theme,
    })
}

/// What the writer compares with, to leave unchanged headers alone.
pub fn stored_headers(
    package: &mut Package,
    document: &str,
    body: &Element,
) -> Result<headers::Headers, DocxError> {
    let theme = related(package, document, "theme")?;
    let theme = props::Theme::read(theme.as_ref());
    headers::read_headers(package, document, body, &theme)
}

/// What the writer compares with, to write unchanged tables of contents as they were.
pub fn stored_tocs(
    package: &mut Package,
    document: &str,
    body: &Element,
) -> Result<Vec<toc::Stored>, DocxError> {
    let theme = related(package, document, "theme")?;
    let theme = props::Theme::read(theme.as_ref());
    let context = part_context(package, document, &theme)?;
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

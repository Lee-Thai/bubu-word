//! Reader and writer for `.docx` files (Office Open XML). No dependency on Tauri.
//!
//! The writer always starts from an existing package (the opened file, or
//! [`blank_docx`]) and replaces only what the editor changed.

mod error;
mod float;
mod fonts;
mod hangul;
mod image_file;
mod package;
mod picture;
mod reader;
mod schema_order;
mod template;
mod writer;
mod xml;

use std::path::Path;

use bubu_docx_model::Document;

use package::Package;

pub use error::DocxError;
pub use image_file::{ImageFormat, ImageInfo};
pub use reader::{read_docx_bytes, read_image};
pub use template::blank_docx;
pub use writer::{write_docx_bytes, write_docx_with_images, Images};

/// A path for a new picture that neither the package nor `added` uses.
pub fn new_image_path(
    base: &[u8],
    added: &Images,
    format: ImageFormat,
) -> Result<String, DocxError> {
    let package = Package::open(base)?;
    let path = |n: usize| format!("word/media/bubu{n}.{}", format.extension());
    Ok((added.len() + 1..)
        .map(path)
        .find(|p| !package.contains(p) && !added.contains_key(p))
        .expect("there are more numbers than files"))
}

/// Reads a .docx file from disk.
pub fn read_docx(path: &Path) -> Result<Document, DocxError> {
    read_docx_bytes(&std::fs::read(path)?)
}

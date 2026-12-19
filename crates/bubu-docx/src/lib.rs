//! Reader and writer for `.docx` files (Office Open XML). No dependency on Tauri.
//!
//! The writer always starts from an existing package (the opened file, or
//! [`blank_docx`]) and replaces only what the editor changed.

mod error;
mod package;
mod reader;
mod schema_order;
mod template;
mod writer;
mod xml;

use std::path::Path;

use bubu_docx_model::Document;

pub use error::DocxError;
pub use reader::read_docx_bytes;
pub use template::blank_docx;
pub use writer::write_docx_bytes;

/// Reads a .docx file from disk.
pub fn read_docx(path: &Path) -> Result<Document, DocxError> {
    read_docx_bytes(&std::fs::read(path)?)
}

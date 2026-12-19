//! Reader for `.docx` files (Office Open XML).
//!
//! Phase 0 scope: paragraphs and runs with bold, italic and underline.

mod error;
mod reader;

pub use error::DocxError;
pub use reader::{read_docx, read_docx_bytes};

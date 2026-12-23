//! Turns `.doc` files (Word 97 to 2003) into `.docx` packages. No dependency on Tauri.
//!
//! The rest of the app only knows .docx files. See docs/decisions/0014-doc-files.md.

mod art;
mod body;
mod bytes;
mod character;
mod document;
mod drawing;
mod error;
mod fields;
mod file;
mod lists;
mod look;
mod names;
mod package;
mod paragraph;
mod pictures;
mod props;
mod run_xml;
mod runs;
mod section;
mod sprm;
mod styles;
mod table;
mod table_row;
mod text;

pub use error::DocError;

/// Content the new file does not have.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Lost {
    Comments,
    /// Drawings in forms that are not supported.
    Shapes,
    /// Parts from other programs. Their pictures are kept.
    Objects,
}

#[derive(Debug)]
pub struct Converted {
    pub docx: Vec<u8>,
    pub lost: Vec<Lost>,
}

/// First bytes of all files that keep streams in one file, which old Office files do.
pub fn is_doc(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])
}

pub fn to_docx(bytes: &[u8]) -> Result<Converted, DocError> {
    Ok(document::Source::read(file::File::open(bytes)?)?.convert())
}

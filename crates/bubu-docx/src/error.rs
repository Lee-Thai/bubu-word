use std::fmt;

/// Errors raised while reading or writing a .docx file. Never contains document text.
#[derive(Debug)]
pub enum DocxError {
    Io(std::io::Error),
    /// The file is not a valid zip archive.
    Zip(zip::result::ZipError),
    /// The archive has no main document part.
    MissingDocumentPart,
    /// A part is not well-formed XML.
    Xml(String),
    /// A part is larger than the reader accepts.
    TooLarge,
    /// A picture in the document has no data to save.
    MissingImage,
}

impl fmt::Display for DocxError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DocxError::Io(e) => write!(f, "I/O error: {e}"),
            DocxError::Zip(e) => write!(f, "not a valid .docx archive: {e}"),
            DocxError::MissingDocumentPart => write!(f, "missing main document part"),
            DocxError::Xml(e) => write!(f, "invalid document XML: {e}"),
            DocxError::MissingImage => write!(f, "missing picture data"),
            DocxError::TooLarge => write!(f, "document part is too large"),
        }
    }
}

impl std::error::Error for DocxError {}

impl From<std::io::Error> for DocxError {
    fn from(e: std::io::Error) -> Self {
        DocxError::Io(e)
    }
}

impl From<zip::result::ZipError> for DocxError {
    fn from(e: zip::result::ZipError) -> Self {
        DocxError::Zip(e)
    }
}

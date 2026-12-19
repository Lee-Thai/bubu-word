use std::fmt;

/// Errors raised while reading a .docx file.
#[derive(Debug)]
pub enum DocxError {
    Io(std::io::Error),
    /// The file is not a valid zip archive.
    Zip(zip::result::ZipError),
    /// The archive has no `word/document.xml`.
    MissingDocumentPart,
    /// `word/document.xml` is not well-formed XML.
    Xml(String),
}

impl fmt::Display for DocxError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DocxError::Io(e) => write!(f, "I/O error: {e}"),
            DocxError::Zip(e) => write!(f, "not a valid .docx archive: {e}"),
            DocxError::MissingDocumentPart => write!(f, "missing word/document.xml"),
            DocxError::Xml(e) => write!(f, "invalid document XML: {e}"),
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
        match e {
            zip::result::ZipError::FileNotFound => DocxError::MissingDocumentPart,
            other => DocxError::Zip(other),
        }
    }
}

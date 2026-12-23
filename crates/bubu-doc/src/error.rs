use std::fmt;

/// Errors raised while reading a .doc file. Never contains document text.
#[derive(Debug, PartialEq, Eq)]
pub enum DocError {
    /// Not a Word document, or a damaged one.
    Invalid,
    /// Protected with a password.
    Encrypted,
    /// Written by Word 95 or older.
    TooOld,
}

impl fmt::Display for DocError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            DocError::Invalid => "not a valid .doc file",
            DocError::Encrypted => "the .doc file is encrypted",
            DocError::TooOld => "the .doc file is older than Word 97",
        })
    }
}

impl std::error::Error for DocError {}

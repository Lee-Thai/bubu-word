use serde::Serialize;

/// Error returned to the frontend, which picks the message to show from `code`.
/// `detail` never contains document content.
#[derive(Debug, Serialize)]
pub struct CommandError {
    pub code: &'static str,
    pub detail: String,
}

pub type CommandResult<T> = Result<T, CommandError>;

impl CommandError {
    pub fn new(code: &'static str, detail: impl ToString) -> Self {
        CommandError {
            code,
            detail: detail.to_string(),
        }
    }
}

impl From<std::io::Error> for CommandError {
    fn from(e: std::io::Error) -> Self {
        let code = match e.kind() {
            std::io::ErrorKind::NotFound => "notFound",
            std::io::ErrorKind::PermissionDenied => "permissionDenied",
            std::io::ErrorKind::StorageFull => "diskFull",
            _ => "io",
        };
        CommandError::new(code, e)
    }
}

impl From<bubu_doc::DocError> for CommandError {
    fn from(e: bubu_doc::DocError) -> Self {
        let code = match e {
            bubu_doc::DocError::Invalid => "invalidDocx",
            bubu_doc::DocError::Encrypted => "encrypted",
            bubu_doc::DocError::TooOld => "tooOld",
        };
        CommandError::new(code, e)
    }
}

impl From<bubu_docx::DocxError> for CommandError {
    fn from(e: bubu_docx::DocxError) -> Self {
        match e {
            bubu_docx::DocxError::Io(e) => e.into(),
            e => CommandError::new("invalidDocx", e),
        }
    }
}

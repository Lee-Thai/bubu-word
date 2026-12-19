use serde::Serialize;

/// Error returned to the frontend. Never contains document content.
#[derive(Debug, Serialize)]
pub struct CommandError {
    pub message: String,
}

impl From<bubu_docx::DocxError> for CommandError {
    fn from(e: bubu_docx::DocxError) -> Self {
        CommandError { message: e.to_string() }
    }
}

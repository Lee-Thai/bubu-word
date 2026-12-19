use std::path::PathBuf;

use bubu_docx_model::Document;

use crate::error::CommandError;

/// Reads the .docx at a path the user picked in the file dialog.
#[tauri::command]
pub fn read_docx(path: String) -> Result<Document, CommandError> {
    Ok(bubu_docx::read_docx(&PathBuf::from(path))?)
}

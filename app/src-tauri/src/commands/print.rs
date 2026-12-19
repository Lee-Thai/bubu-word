use std::sync::mpsc;

use bubu_docx_model::PageSetup;
use tauri::{AppHandle, Manager, WebviewWindow};

use super::document::{file_dialog, pick_save_path};
use crate::error::{CommandError, CommandResult};
use crate::printing;

/// Shows the print dialog of the system.
#[tauri::command(async)]
pub fn print_document(window: WebviewWindow, page: PageSetup) -> CommandResult<()> {
    printing::show_print_dialog(&window, page).map_err(failed)
}

/// Asks for a file and writes the document to it as PDF, laid out as for printing.
#[tauri::command(async)]
pub fn export_pdf(
    app: AppHandle,
    window: WebviewWindow,
    page: PageSetup,
    suggested_name: String,
) -> CommandResult<bool> {
    let dialog = file_dialog(&app, &window);
    let Some(target) = pick_save_path(dialog, &suggested_name, "pdf")? else {
        return Ok(false);
    };

    // The webview writes to a private file first, so a failure cannot damage `target`.
    let folder = app.path().app_cache_dir().map_err(failed)?;
    std::fs::create_dir_all(&folder)?;
    let draft = folder.join(format!("export-{}.pdf", std::process::id()));
    let _ = std::fs::remove_file(&draft);

    let (done, result) = mpsc::channel();
    let pdf = printing::write_pdf(&window, page, &draft, done)
        .map_err(failed)
        .and_then(|()| result.recv().map_err(failed))
        .and_then(|ok| match ok {
            true => Ok(std::fs::read(&draft)?),
            false => Err(CommandError::new("print", "the webview reported a failure")),
        });
    let _ = std::fs::remove_file(&draft);
    bubu_storage::write_atomic(&target, &pdf?)?;
    Ok(true)
}

fn failed(e: impl ToString) -> CommandError {
    CommandError::new("print", e)
}

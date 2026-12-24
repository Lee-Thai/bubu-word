use std::path::PathBuf;
use std::sync::mpsc;

use bubu_docx_model::PageSetup;
use tauri::{AppHandle, Manager, WebviewWindow};

use super::document::{file_dialog, pick_save_path};
use crate::error::{CommandError, CommandResult};
use crate::printing::{self, Size};

/// Turns the sheets the webview has laid out into a PDF. Asks where to save it, or sends it
/// to the printer when there is no name. Printing a PDF, and not the webview, lets the
/// frontend take the sheets away while the dialog is still open. `sizes` are those of the
/// pages, in twips. `page` is paper that all of them fit on.
#[tauri::command(async)]
pub fn print_pages(
    app: AppHandle,
    window: WebviewWindow,
    page: PageSetup,
    sizes: Vec<Size>,
    suggested_name: Option<String>,
) -> CommandResult<()> {
    let target: Option<PathBuf> = match suggested_name {
        Some(name) => match pick_save_path(file_dialog(&app, &window), &name, "pdf")? {
            Some(path) => Some(path),
            None => return Ok(()),
        },
        None => None,
    };
    let pdf = print_page(&app, &window, page)?;
    let pdf = printing::cut_pages(pdf, &sizes).map_err(failed)?;
    match target {
        Some(target) => Ok(bubu_storage::write_atomic(&target, &pdf)?),
        None => {
            let draft = printing::waiting_file(&app).map_err(failed)?;
            printing::print_pdf(&window, &sizes, pdf, &draft).map_err(failed)
        }
    }
}

/// What the webview shows, laid out as for printing.
fn print_page(app: &AppHandle, window: &WebviewWindow, page: PageSetup) -> CommandResult<Vec<u8>> {
    // The webview writes to a private file first, so a failure cannot damage the target.
    let folder = app.path().app_cache_dir().map_err(failed)?;
    std::fs::create_dir_all(&folder)?;
    let draft = folder.join(format!("export-{}.pdf", std::process::id()));
    let _ = std::fs::remove_file(&draft);

    let (done, result) = mpsc::channel();
    let pdf = printing::write_pdf(window, page, &draft, done)
        .map_err(failed)
        .and_then(|()| result.recv().map_err(failed))
        .and_then(|ok| match ok {
            true => Ok(std::fs::read(&draft)?),
            false => Err(CommandError::new("print", "the webview reported a failure")),
        });
    let _ = std::fs::remove_file(&draft);
    pdf
}

fn failed(e: impl ToString) -> CommandError {
    CommandError::new("print", e)
}

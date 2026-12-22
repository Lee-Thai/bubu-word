use std::path::PathBuf;
use std::sync::{mpsc, Mutex, MutexGuard};

use bubu_docx_model::PageSetup;
use tauri::{AppHandle, Manager, State, WebviewWindow};

use super::document::{file_dialog, pick_save_path};
use crate::error::{CommandError, CommandResult};
use crate::printing::{self, stamp};

/// A PDF without its headers yet. The frontend has to lay them out first, and can only do
/// that once it knows how many pages there are.
pub struct Job {
    /// Nothing when it goes to the printer.
    target: Option<PathBuf>,
    pdf: Vec<u8>,
}

#[derive(Default)]
pub struct PendingPrint(Mutex<Option<Job>>);

impl PendingPrint {
    fn job(&self) -> MutexGuard<'_, Option<Job>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// Shows the print dialog of the system, for documents without headers and footers.
#[tauri::command(async)]
pub fn print_document(window: WebviewWindow, page: PageSetup) -> CommandResult<()> {
    printing::show_print_dialog(&window, page).map_err(failed)
}

/// Prints the text into a PDF and returns the number of pages. Asks for a file first,
/// unless there is no name to suggest because it goes to the printer. Returns nothing
/// when the user cancels.
#[tauri::command(async)]
pub fn start_pdf(
    app: AppHandle,
    window: WebviewWindow,
    pending: State<PendingPrint>,
    page: PageSetup,
    suggested_name: Option<String>,
) -> CommandResult<Option<usize>> {
    let target = match suggested_name {
        Some(name) => match pick_save_path(file_dialog(&app, &window), &name, "pdf")? {
            Some(path) => Some(path),
            None => return Ok(None),
        },
        None => None,
    };
    let pdf = print_page(&app, &window, page)?;
    let count = stamp::page_count(&pdf).map_err(failed)?;
    *pending.job() = Some(Job { target, pdf });
    Ok(Some(count))
}

/// Saves or prints what `start_pdf` began. With `headers`, the page now shows one sheet of
/// headers and footers for every page.
#[tauri::command(async)]
pub fn finish_pdf(
    app: AppHandle,
    window: WebviewWindow,
    pending: State<PendingPrint>,
    page: PageSetup,
    headers: Option<PageSetup>,
) -> CommandResult<()> {
    let job = pending.job().take();
    let Job { target, mut pdf } = job.ok_or_else(|| failed("nothing was started"))?;
    if let Some(headers) = headers {
        let headers = print_page(&app, &window, headers)?;
        pdf = stamp::stamp(&pdf, &headers).map_err(failed)?;
    }
    match target {
        Some(target) => Ok(bubu_storage::write_atomic(&target, &pdf)?),
        None => {
            let draft = printing::waiting_file(&app).map_err(failed)?;
            printing::print_pdf(&window, page, pdf, &draft).map_err(failed)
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

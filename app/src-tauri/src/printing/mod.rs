//! Printing through the webview of the system, so paper matches the editor.
//!
//! The print rules in `app/src/styles/print.css` hide the interface. Margins come from
//! here because WebKit takes them from the print job and not from CSS.

#[cfg(target_os = "macos")]
mod macos;
pub mod stamp;
#[cfg(windows)]
mod windows;

use std::path::PathBuf;

use tauri::{AppHandle, Manager};

#[cfg(target_os = "macos")]
pub use macos::{print_pdf, show_print_dialog, write_pdf};
#[cfg(windows)]
pub use windows::{print_pdf, show_print_dialog, write_pdf};

/// Where a document waits for another app to print it. Only Windows needs that.
pub fn waiting_file(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_cache_dir()?.join("print.pdf"))
}

/// Text of the user must not stay on the disk for longer than needed.
pub fn remove_waiting_file(app: &AppHandle) {
    if let Ok(path) = waiting_file(app) {
        let _ = std::fs::remove_file(path);
    }
}

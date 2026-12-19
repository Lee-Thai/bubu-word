//! Printing through the webview of the system, so paper matches the editor.
//!
//! The print rules in `app/src/styles/print.css` hide the interface. Margins come from
//! here because WebKit takes them from the print job and not from CSS.

#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "macos")]
pub use macos::{show_print_dialog, write_pdf};
#[cfg(windows)]
pub use windows::{show_print_dialog, write_pdf};

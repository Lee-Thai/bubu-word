use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use bubu_docx::{blank_docx, Images};

/// The open document, as far as Rust needs to know it.
///
/// Paths stay here and are never accepted from the webview, so the webview can only
/// reach files the user picked in a native dialog.
#[derive(Clone)]
pub struct OpenFile {
    /// Package the document was read from. Saving starts from a copy of it.
    pub base: Vec<u8>,
    pub path: Option<PathBuf>,
    /// Name of the .doc file it was made from. That file is never written to, so there is
    /// no `path` until the document has a file of its own.
    pub old_name: Option<String>,
    /// Pictures added since then.
    pub images: Images,
}

impl Default for OpenFile {
    fn default() -> Self {
        OpenFile {
            base: blank_docx(),
            path: None,
            old_name: None,
            images: Images::new(),
        }
    }
}

#[derive(Default)]
pub struct Session {
    file: Mutex<OpenFile>,
    /// Set once the frontend runs and can ask about unsaved changes.
    ready: Mutex<bool>,
}

impl Session {
    pub fn file(&self) -> MutexGuard<'_, OpenFile> {
        self.file.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn set_ready(&self) {
        *self.ready.lock().unwrap_or_else(|e| e.into_inner()) = true;
    }

    pub fn is_ready(&self) -> bool {
        *self.ready.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// File name without its extension, for display.
pub fn display_name(path: &Path) -> String {
    path.file_stem()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

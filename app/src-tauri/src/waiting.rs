//! Files the system asks the app to open: a double click, or "Open with".

use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::Mutex;

/// The file to open next. It may come before the frontend runs, so it waits here.
///
/// The frontend only learns that there is one. The path never comes from the webview.
#[derive(Default)]
pub struct WaitingFile(Mutex<Option<PathBuf>>);

impl WaitingFile {
    pub fn put(&self, path: PathBuf) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(path);
    }

    pub fn take(&self) -> Option<PathBuf> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }
}

/// The file in the arguments the app was started with. This is how Windows passes it, in a
/// new process for every file.
pub fn from_args(args: impl IntoIterator<Item = OsString>) -> Option<PathBuf> {
    let file = args
        .into_iter()
        .skip(1)
        .find(|arg| !arg.is_empty() && !arg.to_string_lossy().starts_with('-'))?;
    std::path::absolute(file).ok()
}

/// macOS sends files to the running app instead, also right after starting it.
#[cfg(target_os = "macos")]
pub fn open_urls(app: &tauri::AppHandle, urls: &[tauri::Url]) {
    use tauri::{Emitter, Manager};

    // There is one window with one document, so only the first file can be shown.
    let Some(path) = urls.iter().find_map(|url| url.to_file_path().ok()) else {
        return;
    };
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    // Reading the open file again would only lose changes.
    let session = app.state::<crate::session::Session>();
    let is_open = session.file().path.as_ref() == Some(&path);
    if !is_open {
        app.state::<WaitingFile>().put(path);
        let _ = app.emit("bubu://file-waiting", ());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Option<PathBuf> {
        from_args(list.iter().map(OsString::from))
    }

    #[test]
    fn finds_the_file_in_the_arguments() {
        let path = std::env::temp_dir().join("Đơn xin nghỉ.docx");
        let text = path.to_str().unwrap();
        assert_eq!(args(&["app", text]), Some(path.clone()));
        assert_eq!(args(&["app", "--flag", text]), Some(path.clone()));
        assert!(args(&["app", "a.docx"]).unwrap().is_absolute());
    }

    #[test]
    fn a_plain_start_has_no_file() {
        assert_eq!(args(&[]), None);
        assert_eq!(args(&["app"]), None);
        assert_eq!(args(&["app", "", "-x"]), None);
    }

    #[test]
    fn a_file_is_opened_once_and_the_last_one_wins() {
        let waiting = WaitingFile::default();
        waiting.put("/a.docx".into());
        waiting.put("/b.docx".into());
        assert_eq!(waiting.take(), Some("/b.docx".into()));
        assert_eq!(waiting.take(), None);
    }
}

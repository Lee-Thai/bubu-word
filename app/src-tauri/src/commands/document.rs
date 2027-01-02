use std::path::PathBuf;

use bubu_docx::write_docx_with_images;
use bubu_docx_model::Document;
use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

use crate::error::{CommandError, CommandResult};
use crate::opening;
use crate::session::{display_name, OpenFile, Session};
use crate::waiting::WaitingFile;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    /// File name, or nothing for a new document.
    pub name: Option<String>,
    /// The name is that of a .doc file, which the document was made from.
    pub is_old: bool,
    /// What such a file had and the document does not, for the user to know.
    pub lost: Vec<&'static str>,
    pub document: Document,
}

#[derive(Serialize)]
pub struct Saved {
    pub name: String,
}

pub fn file_dialog(app: &AppHandle, window: &WebviewWindow) -> FileDialogBuilder<tauri::Wry> {
    app.dialog().file().set_parent(window)
}

/// Waits for a save dialog and makes sure the result has the wanted extension.
pub fn pick_save_path(
    dialog: FileDialogBuilder<tauri::Wry>,
    name: &str,
    extension: &str,
) -> CommandResult<Option<PathBuf>> {
    let picked = dialog
        .add_filter(extension, &[extension])
        .set_file_name(format!("{name}.{extension}"))
        .blocking_save_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| CommandError::new("io", e))?;
    let matches = path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case(extension));
    if matches {
        return Ok(Some(path));
    }
    // The dialog did not ask about this changed name, so never overwrite with it.
    let mut full = path.into_os_string();
    full.push(format!(".{extension}"));
    let full = PathBuf::from(full);
    if full.exists() {
        return Err(CommandError::new("alreadyExists", "file exists"));
    }
    Ok(Some(full))
}

fn set_title(app: &AppHandle, name: Option<&str>) {
    if let Some(window) = app.get_webview_window("main") {
        let title = match name {
            Some(name) => format!("{name} - Bubu Word"),
            None => "Bubu Word".to_string(),
        };
        let _ = window.set_title(&title);
    }
}

/// Makes `file` the open document and returns what the editor needs.
pub fn activate(app: &AppHandle, session: &Session, file: OpenFile) -> CommandResult<Opened> {
    let document = bubu_docx::read_docx_bytes(&file.base)?;
    let is_old = file.path.is_none() && file.old_name.is_some();
    let name = match &file.path {
        Some(path) => Some(display_name(path)),
        None => file.old_name.clone(),
    };
    set_title(app, name.as_deref());
    *session.file() = file;
    Ok(Opened {
        name,
        is_old,
        lost: vec![],
        document,
    })
}

#[tauri::command(async)]
pub fn new_document(app: AppHandle, session: State<Session>) -> CommandResult<Opened> {
    session.set_ready();
    activate(&app, &session, OpenFile::default())
}

/// Asks for a file and opens it. Returns nothing when the user cancels.
#[tauri::command(async)]
pub fn open_document(
    app: AppHandle,
    window: WebviewWindow,
    session: State<Session>,
) -> CommandResult<Option<Opened>> {
    let picked = file_dialog(&app, &window)
        .add_filter("Word", &["docx", "doc"])
        .blocking_pick_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| CommandError::new("io", e))?;
    open_path(&app, &session, path).map(Some)
}

/// Opens the file the system asked for. Returns nothing when there is none.
#[tauri::command(async)]
pub fn open_waiting_file(
    app: AppHandle,
    session: State<Session>,
    waiting: State<WaitingFile>,
) -> CommandResult<Option<Opened>> {
    let Some(path) = waiting.take() else {
        return Ok(None);
    };
    let opened = open_path(&app, &session, path)?;
    session.set_ready();
    Ok(Some(opened))
}

fn open_path(app: &AppHandle, session: &Session, path: PathBuf) -> CommandResult<Opened> {
    let base = std::fs::read(&path)?;
    let (file, lost) = opening::read(path, base)?;
    let opened = activate(app, session, file)?;
    Ok(Opened { lost, ..opened })
}

/// Saves to the current file, or asks for one when there is none or `save_as` is set.
#[tauri::command(async)]
pub fn save_document(
    app: AppHandle,
    window: WebviewWindow,
    session: State<Session>,
    document: Document,
    save_as: bool,
    suggested_name: String,
) -> CommandResult<Option<Saved>> {
    let OpenFile {
        base, path, images, ..
    } = session.file().clone();
    let path = match path {
        Some(path) if !save_as => path,
        current => {
            let name = current.as_deref().map_or(suggested_name, display_name);
            match pick_save_path(file_dialog(&app, &window), &name, "docx")? {
                Some(path) => path,
                None => return Ok(None),
            }
        }
    };
    let bytes = write_docx_with_images(&document, &base, &images)?;
    bubu_storage::write_atomic(&path, &bytes)?;
    let name = display_name(&path);
    set_title(&app, Some(&name));
    session.file().path = Some(path);
    Ok(Some(Saved { name }))
}

/// Writes a plain text copy. The open document keeps its own file.
#[tauri::command(async)]
pub fn export_text(
    app: AppHandle,
    window: WebviewWindow,
    document: Document,
    suggested_name: String,
) -> CommandResult<bool> {
    let dialog = file_dialog(&app, &window);
    let Some(path) = pick_save_path(dialog, &suggested_name, "txt")? else {
        return Ok(false);
    };
    bubu_storage::write_atomic(&path, document.plain_text().as_bytes())?;
    Ok(true)
}

use std::time::{SystemTime, UNIX_EPOCH};

use bubu_docx::{write_docx_with_images, Images};
use bubu_docx_model::Document;
use bubu_storage::{Meta, Recovery};
use serde::Serialize;
use tauri::{AppHandle, State};

use super::document::{activate, Opened};
use crate::error::CommandResult;
use crate::session::{OpenFile, Session};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoverableDocument {
    id: String,
    name: String,
    saved_at: u64,
}

/// Stores a recovery copy. The user's own file is not touched.
#[tauri::command(async)]
pub fn autosave(
    session: State<Session>,
    recovery: State<Recovery>,
    document: Document,
    name: String,
) -> CommandResult<()> {
    let OpenFile {
        base,
        path,
        old_name,
        images,
    } = session.file().clone();
    let bytes = write_docx_with_images(&document, &base, &images)?;
    let saved_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64);
    recovery.save(
        &bytes,
        &Meta {
            name,
            path,
            old_name,
            saved_at,
        },
    )?;
    Ok(())
}

#[tauri::command(async)]
pub fn clear_autosave(recovery: State<Recovery>) -> CommandResult<()> {
    Ok(recovery.clear()?)
}

/// Newest document left behind by an instance that did not close normally.
#[tauri::command(async)]
pub fn find_recovery(recovery: State<Recovery>) -> Option<RecoverableDocument> {
    let orphan = recovery.orphans().into_iter().next()?;
    Some(RecoverableDocument {
        id: orphan.id,
        name: orphan.meta.name,
        saved_at: orphan.meta.saved_at,
    })
}

#[tauri::command(async)]
pub fn restore_recovery(
    app: AppHandle,
    session: State<Session>,
    recovery: State<Recovery>,
    id: String,
) -> CommandResult<Opened> {
    let (base, meta) = recovery.read_orphan(&id)?;
    let file = OpenFile {
        base: base.clone(),
        path: meta.path.clone(),
        old_name: meta.old_name.clone(),
        images: Images::new(),
    };
    let opened = activate(&app, &session, file)?;
    // Take over the copy before removing the old one, so it always exists on disk.
    recovery.save(&base, &meta)?;
    recovery.remove_orphan(&id)?;
    Ok(opened)
}

#[tauri::command(async)]
pub fn discard_recovery(recovery: State<Recovery>, id: String) -> CommandResult<()> {
    Ok(recovery.remove_orphan(&id)?)
}

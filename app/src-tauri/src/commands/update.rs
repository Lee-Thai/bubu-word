//! Updates, see docs/decisions/0001. Only runs when the user asks for it.

use std::sync::Mutex;
use std::time::Duration;

use bubu_storage::Recovery;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use crate::error::{CommandError, CommandResult};

const CHECK_TIMEOUT: Duration = Duration::from_secs(30);

/// The update found by the last check.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct Available {
    version: String,
}

/// Looks for a newer version. Returns nothing when there is none.
#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> CommandResult<Option<Available>> {
    // Without a key no update could be verified, so do not even look for one.
    if !has_public_key(&app.config().plugins) {
        return Err(CommandError::new("updateNotConfigured", "no public key"));
    }
    let on_exit = app.clone();
    let update = app
        .updater_builder()
        .timeout(CHECK_TIMEOUT)
        // The Windows installer ends this process without the usual cleanup.
        .on_before_exit(move || clear_recovery(&on_exit))
        .build()?
        .check()
        .await?;
    let available = update.as_ref().map(|u| Available {
        version: u.version.clone(),
    });
    *pending.0.lock().unwrap() = update;
    Ok(available)
}

/// Downloads, verifies and installs the update found before, then restarts the app.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> CommandResult<()> {
    let update = pending.0.lock().unwrap().clone();
    let Some(mut update) = update else {
        return Err(CommandError::new("update", "nothing to install"));
    };
    // The limit for the check is too short for a download over a slow connection.
    update.timeout = None;
    update.download_and_install(|_, _| {}, || {}).await?;
    clear_recovery(&app);
    app.restart()
}

fn has_public_key(plugins: &tauri::utils::config::PluginConfig) -> bool {
    plugins
        .0
        .get("updater")
        .and_then(|updater| updater.get("pubkey")?.as_str())
        .is_some_and(|key| !key.trim().is_empty())
}

fn clear_recovery(app: &AppHandle) {
    let _ = app.state::<Recovery>().clear();
}

impl From<Error> for CommandError {
    fn from(e: Error) -> Self {
        let code = match e {
            Error::Reqwest(_) | Error::Network(_) => "network",
            Error::ReleaseNotFound | Error::TargetNotFound(_) | Error::TargetsNotFound(_) => {
                "updateNotFound"
            }
            Error::Minisign(_)
            | Error::Base64(_)
            | Error::SignatureUtf8(_)
            | Error::SignedVersionMismatch { .. }
            | Error::MissingSignedVersion => "updateSignature",
            _ => "update",
        };
        CommandError::new(code, e)
    }
}

use bubu_storage::Recovery;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Closes the app. The frontend calls this after dealing with unsaved changes.
#[tauri::command]
pub fn quit(app: AppHandle, recovery: State<Recovery>) {
    let _ = recovery.clear();
    app.exit(0);
}

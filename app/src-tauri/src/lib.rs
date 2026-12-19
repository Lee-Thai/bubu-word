mod commands;
mod error;

/// Starts the Tauri application. Commands stay thin and call into `crates/`.
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![commands::read_docx])
        .run(tauri::generate_context!())
        .expect("error while running Bubu Word");
}

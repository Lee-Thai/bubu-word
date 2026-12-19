/// Starts the Tauri application. Commands stay thin and call into `crates/`.
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Bubu Word");
}

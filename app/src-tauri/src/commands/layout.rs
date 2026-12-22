use bubu_layout::{Flow, Page};

/// Decides where pages end in a document that the webview has measured.
#[tauri::command(async)]
pub fn paginate(flow: Flow) -> Vec<Page> {
    bubu_layout::paginate(&flow)
}

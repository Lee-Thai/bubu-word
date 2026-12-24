use bubu_layout::{Floating, Flow, Page};

/// Decides where pages end in a document that the webview has measured.
#[tauri::command(async)]
pub fn paginate(flow: Flow) -> Vec<Page> {
    bubu_layout::paginate(&flow)
}

/// Left and top edge of every picture that stands freely on a page.
#[tauri::command(async)]
pub fn place_floats(floats: Vec<Floating>) -> Vec<(f64, f64)> {
    floats.iter().map(bubu_layout::place).collect()
}

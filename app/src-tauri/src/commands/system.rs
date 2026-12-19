use serde::Serialize;

use crate::error::{CommandError, CommandResult};

/// Names of the installed font families. WebKit has no API for this.
#[tauri::command(async)]
pub fn list_fonts() -> CommandResult<Vec<String>> {
    let mut families = font_kit::source::SystemSource::new()
        .all_families()
        .map_err(|e| CommandError::new("fonts", e))?;
    // Names starting with a dot are private to macOS, with @ are vertical on Windows.
    families.retain(|f| !f.starts_with(['.', '@']));
    families.sort_by_key(|f| f.to_lowercase());
    families.dedup();
    Ok(families)
}

#[derive(Serialize)]
pub struct Clipboard {
    html: Option<String>,
    text: Option<String>,
}

/// Reads the clipboard for the paste buttons. Webviews block or prompt for this.
#[tauri::command(async)]
pub fn read_clipboard() -> CommandResult<Clipboard> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| CommandError::new("clipboard", e))?;
    Ok(Clipboard {
        html: clipboard.get().html().ok(),
        text: clipboard.get_text().ok(),
    })
}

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

/// Addresses are in documents from anyone, so only kinds that open a page, a new mail
/// or a call are let through. Files and programs never are.
fn is_safe_link(url: &str) -> bool {
    let scheme = url.split(':').next().unwrap_or_default().to_lowercase();
    url.contains(':')
        && matches!(scheme.as_str(), "http" | "https" | "mailto" | "tel" | "ftp")
        && !url.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// Opens an address in the app the system uses for it. The user clicked on it.
#[tauri::command]
pub fn open_link(url: String) -> CommandResult<()> {
    if is_safe_link(&url) && show_link(&url) {
        Ok(())
    } else {
        // Without the address, which is part of the document.
        Err(CommandError::new("link", "the address cannot be opened"))
    }
}

#[cfg(target_os = "macos")]
fn show_link(url: &str) -> bool {
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSString, NSURL};
    NSURL::URLWithString(&NSString::from_str(url))
        .is_some_and(|url| NSWorkspace::sharedWorkspace().openURL(&url))
}

#[cfg(windows)]
fn show_link(url: &str) -> bool {
    open_with_system(&windows::core::HSTRING::from(url))
}

#[cfg(windows)]
pub fn open_with_system(target: &windows::core::HSTRING) -> bool {
    use windows::core::w;
    use windows::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    // SAFETY: all strings live until the call returns.
    let result = unsafe { ShellExecuteW(None, w!("open"), target, None, None, SW_SHOWNORMAL) };
    // Values up to 32 are errors.
    result.0 as usize > 32
}

#[cfg(not(any(target_os = "macos", windows)))]
fn show_link(_url: &str) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::is_safe_link;

    #[test]
    fn opens_only_pages_mails_and_calls() {
        for url in [
            "https://vi-du.test/a?b=c#d",
            "HTTP://a.test",
            "mailto:a@b.test",
            "tel:+84123",
        ] {
            assert!(is_safe_link(url), "{url}");
        }
        for url in [
            "",
            "https",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "ms-word:ofe|u|x",
            "/bin/sh",
            "https://a.test/\n",
            "https://a.test/ b",
        ] {
            assert!(!is_safe_link(url), "{url}");
        }
    }
}

//! Native menu bar. Only macOS has one; it is needed there for the clipboard shortcuts,
//! and its Quit item must ask about unsaved changes first.

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Runtime};

pub const QUIT: &str = "quit";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let application = Submenu::with_items(
        app,
        "Bubu Word",
        true,
        &[
            &PredefinedMenuItem::hide(app, Some("Ẩn Bubu Word"))?,
            &PredefinedMenuItem::hide_others(app, Some("Ẩn ứng dụng khác"))?,
            &PredefinedMenuItem::show_all(app, Some("Hiện tất cả"))?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, QUIT, "Thoát Bubu Word", true, Some("Cmd+Q"))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Sửa",
        true,
        &[
            &PredefinedMenuItem::cut(app, Some("Cắt"))?,
            &PredefinedMenuItem::copy(app, Some("Sao chép"))?,
            &PredefinedMenuItem::paste(app, Some("Dán"))?,
            &PredefinedMenuItem::select_all(app, Some("Chọn tất cả"))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Cửa sổ",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("Thu nhỏ"))?,
            &PredefinedMenuItem::fullscreen(app, Some("Toàn màn hình"))?,
        ],
    )?;
    Menu::with_items(app, &[&application, &edit, &window])
}

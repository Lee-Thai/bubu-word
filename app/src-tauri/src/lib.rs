mod commands;
mod error;
#[cfg(target_os = "macos")]
mod menu;
mod printing;
mod rtf;
mod session;

use bubu_storage::Recovery;
use tauri::{Emitter, Manager, WindowEvent};

use commands::{app, document, image, print, recovery, system, update};
use session::Session;

/// Asks the frontend to close. It replies with the `quit` command.
const CLOSE_REQUESTED: &str = "bubu://close-requested";

/// Starts the Tauri application.
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Session::default())
        .manage(update::PendingUpdate::default())
        .manage(print::PendingPrint::default())
        .setup(|app| {
            let folder = app.path().app_data_dir()?.join("recovery");
            app.manage(Recovery::new(folder));
            printing::remove_waiting_file(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Before the frontend runs there is nothing to lose, and nobody to ask.
                if window.state::<Session>().is_ready() {
                    api.prevent_close();
                    let _ = window.emit(CLOSE_REQUESTED, ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app::app_version,
            app::quit,
            document::new_document,
            document::open_document,
            document::save_document,
            document::export_text,
            image::pick_image,
            image::add_image,
            image::read_image,
            image::image_size,
            image::read_clipboard_image,
            image::read_clipboard_rtf_images,
            print::print_document,
            print::start_pdf,
            print::finish_pdf,
            recovery::autosave,
            recovery::clear_autosave,
            recovery::find_recovery,
            recovery::restore_recovery,
            recovery::discard_recovery,
            system::list_fonts,
            system::open_link,
            system::read_clipboard,
            update::check_update,
            update::install_update,
        ]);

    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu::build).on_menu_event(|app, event| {
        if event.id() == menu::QUIT {
            if app.state::<Session>().is_ready() {
                let _ = app.emit(CLOSE_REQUESTED, ());
            } else {
                app.exit(0);
            }
        }
    });

    builder
        .run(tauri::generate_context!())
        .expect("error while running Bubu Word");
}

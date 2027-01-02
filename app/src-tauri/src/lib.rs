mod commands;
mod error;
#[cfg(target_os = "macos")]
mod menu;
mod opening;
mod printing;
mod rtf;
mod session;
mod waiting;

use bubu_storage::Recovery;
use tauri::{Emitter, Manager, WindowEvent};

use commands::{app, document, image, layout, print, recovery, system, update};
use session::Session;
use waiting::WaitingFile;

/// Asks the frontend to close. It replies with the `quit` command.
const CLOSE_REQUESTED: &str = "bubu://close-requested";

/// Starts the Tauri application.
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Session::default())
        .manage(WaitingFile::default())
        .manage(update::PendingUpdate::default())
        .setup(|app| {
            let folder = app.path().app_data_dir()?.join("recovery");
            app.manage(Recovery::new(folder));
            printing::remove_waiting_file(app.handle());
            if let Some(path) = waiting::from_args(std::env::args_os()) {
                app.state::<WaitingFile>().put(path);
            }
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
            document::open_waiting_file,
            document::save_document,
            document::export_text,
            image::pick_image,
            image::add_image,
            image::read_image,
            image::image_size,
            image::read_clipboard_image,
            image::read_clipboard_rtf_images,
            layout::paginate,
            layout::place_floats,
            print::print_pages,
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
        .build(tauri::generate_context!())
        .expect("error while running Bubu Word")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &_event {
                waiting::open_urls(_app, urls);
            }
        });
}

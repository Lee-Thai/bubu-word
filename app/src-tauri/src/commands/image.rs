use bubu_docx::{new_image_path, read_image as read_packed_image, ImageInfo};
use serde::Serialize;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, State, WebviewWindow};

use super::document::file_dialog;
use crate::error::{CommandError, CommandResult};
use crate::rtf;
use crate::session::Session;

const MAX_SIZE: usize = 64 * 1024 * 1024;

/// Offered in the open dialog. The webview converts what .docx cannot hold.
const EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "bmp", "webp", "tif", "tiff", "heic", "heif",
];

/// Natural size in EMU.
#[derive(Serialize)]
pub struct AddedImage {
    id: String,
    width: u32,
    height: u32,
}

fn check_size(size: usize) -> CommandResult<()> {
    if size > MAX_SIZE {
        return Err(CommandError::new("imageTooLarge", size));
    }
    Ok(())
}

/// Asks for a picture file and returns its content. Empty when the user cancels.
#[tauri::command(async)]
pub fn pick_image(app: AppHandle, window: WebviewWindow) -> CommandResult<Response> {
    let picked = file_dialog(&app, &window)
        .add_filter("image", EXTENSIONS)
        .blocking_pick_file();
    let Some(picked) = picked else {
        return Ok(Response::new(vec![]));
    };
    let path = picked.into_path().map_err(|e| CommandError::new("io", e))?;
    check_size(std::fs::metadata(&path)?.len() as usize)?;
    let data = std::fs::read(&path)?;
    if data.is_empty() {
        return Err(CommandError::new("imageUnreadable", "empty file"));
    }
    Ok(Response::new(data))
}

/// Keeps a picture for the open document. Fails with `imageFormat` when the webview has
/// to convert it first.
#[tauri::command(async)]
pub fn add_image(session: State<Session>, request: Request) -> CommandResult<AddedImage> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err(CommandError::new("imageUnreadable", "no data"));
    };
    check_size(data.len())?;
    let info = ImageInfo::read(data)
        .filter(|info| !info.turned)
        .ok_or_else(|| CommandError::new("imageFormat", "needs converting"))?;

    let mut file = session.file();
    let known = file.images.iter().find(|(_, d)| *d == data);
    let id = match known.map(|(id, _)| id.clone()) {
        Some(id) => id,
        None => {
            let id = new_image_path(&file.base, &file.images, info.format)?;
            file.images.insert(id.clone(), data.clone());
            id
        }
    };
    Ok(AddedImage {
        id,
        width: info.width,
        height: info.height,
    })
}

fn find(session: &Session, id: &str) -> CommandResult<Vec<u8>> {
    let file = session.file();
    let data = match file.images.get(id) {
        Some(data) => Some(data.clone()),
        None => read_packed_image(&file.base, id)?,
    };
    data.ok_or_else(|| CommandError::new("imageUnreadable", "no such picture"))
}

/// Content of a picture in the open document.
#[tauri::command(async)]
pub fn read_image(session: State<Session>, id: String) -> CommandResult<Response> {
    find(&session, &id).map(Response::new)
}

/// Natural size in EMU of a picture in the open document.
#[tauri::command(async)]
pub fn image_size(session: State<Session>, id: String) -> CommandResult<(u32, u32)> {
    let info = ImageInfo::read(&find(&session, &id)?)
        .ok_or_else(|| CommandError::new("imageUnreadable", "broken picture"))?;
    Ok((info.width, info.height))
}

/// A picture from the clipboard for the paste button: width and height as little-endian
/// numbers, then RGBA pixels. Empty when there is none.
#[tauri::command(async)]
pub fn read_clipboard_image() -> CommandResult<Response> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| CommandError::new("clipboard", e))?;
    let Ok(image) = clipboard.get_image() else {
        return Ok(Response::new(vec![]));
    };
    let mut out = Vec::with_capacity(image.bytes.len() + 8);
    for side in [image.width, image.height] {
        out.extend((side as u32).to_le_bytes());
    }
    out.extend_from_slice(&image.bytes);
    Ok(Response::new(out))
}

#[cfg(target_os = "macos")]
fn clipboard_rtf() -> Option<Vec<u8>> {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeRTF};
    // SAFETY: the name of the type is a constant of the system.
    let rtf = unsafe { NSPasteboardTypeRTF };
    let data = NSPasteboard::generalPasteboard().dataForType(rtf)?;
    Some(data.to_vec())
}

#[cfg(windows)]
fn clipboard_rtf() -> Option<Vec<u8>> {
    let format = clipboard_win::register_format("Rich Text Format")?;
    clipboard_win::get_clipboard(clipboard_win::formats::RawData(format.get())).ok()
}

#[cfg(not(any(target_os = "macos", windows)))]
fn clipboard_rtf() -> Option<Vec<u8>> {
    None
}

#[derive(Serialize)]
struct RtfImage {
    size: Option<rtf::Size>,
    crop: rtf::Crop,
    turn: rtf::Turn,
    length: usize,
}

/// The pictures that Word copied along with text, in order: the length of a JSON list as
/// a little-endian number, the list, then the pictures one after another.
#[tauri::command(async)]
pub fn read_clipboard_rtf_images() -> CommandResult<Response> {
    let pictures = rtf::pictures(&clipboard_rtf().unwrap_or_default());
    check_size(pictures.iter().map(|p| p.data.len()).sum())?;
    let mut data = vec![];
    let mut list = vec![];
    for picture in pictures {
        data.extend_from_slice(&picture.data);
        list.push(RtfImage {
            size: picture.size,
            crop: picture.crop,
            turn: picture.turn,
            length: picture.data.len(),
        });
    }
    let list = serde_json::to_vec(&list).map_err(|e| CommandError::new("clipboard", e))?;
    let mut out = (list.len() as u32).to_le_bytes().to_vec();
    out.extend(list);
    out.extend(data);
    Ok(Response::new(out))
}

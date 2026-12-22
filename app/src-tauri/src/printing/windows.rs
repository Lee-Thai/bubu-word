use std::path::Path;
use std::sync::mpsc::Sender;

use bubu_docx_model::PageSetup;
use tauri::webview::PlatformWebview;
use tauri::WebviewWindow;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment6, ICoreWebView2PrintSettings, ICoreWebView2_7,
    COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE, COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
};
use webview2_com::PrintToPdfCompletedHandler;
use windows::core::{Interface, Result, HSTRING};

/// Paper size and margins come from the `@page` rule of the frontend.
pub fn show_print_dialog(window: &WebviewWindow, _page: PageSetup) -> tauri::Result<()> {
    window.print()
}

/// Opens a finished PDF in the app for it, Edge unless the user chose another. WebView2 can
/// only print what it shows.
pub fn print_pdf(
    _window: &WebviewWindow,
    _page: PageSetup,
    pdf: Vec<u8>,
    draft: &Path,
) -> tauri::Result<()> {
    std::fs::write(draft, pdf)?;
    if crate::commands::system::open_with_system(&HSTRING::from(draft)) {
        Ok(())
    } else {
        Err(std::io::Error::other("no app opens PDF files").into())
    }
}

/// Writes a PDF and reports on `done` whether that worked.
pub fn write_pdf(
    window: &WebviewWindow,
    page: PageSetup,
    path: &Path,
    done: Sender<bool>,
) -> tauri::Result<()> {
    let path = HSTRING::from(path);
    window.with_webview(move |webview| {
        // SAFETY: Tauri runs this on the thread that owns the webview.
        if unsafe { print_to_pdf(&webview, page, &path, done.clone()) }.is_err() {
            let _ = done.send(false);
        }
    })
}

unsafe fn print_to_pdf(
    webview: &PlatformWebview,
    page: PageSetup,
    path: &HSTRING,
    done: Sender<bool>,
) -> Result<()> {
    let core: ICoreWebView2_7 = webview.controller().CoreWebView2()?.cast()?;
    let environment: ICoreWebView2Environment6 = webview.environment().cast()?;
    let settings = environment.CreatePrintSettings()?;
    apply(&settings, page)?;
    let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, success| {
        let _ = done.send(result.is_ok() && success);
        Ok(())
    }));
    core.PrintToPdf(path, &settings, &handler)
}

unsafe fn apply(settings: &ICoreWebView2PrintSettings, page: PageSetup) -> Result<()> {
    let inches = |twips: u32| f64::from(twips) / 1440.0;
    settings.SetOrientation(if page.width > page.height {
        COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
    } else {
        COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
    })?;
    // WebView2 swaps the sides itself for landscape, so give the portrait size.
    settings.SetPageWidth(inches(page.width.min(page.height)))?;
    settings.SetPageHeight(inches(page.width.max(page.height)))?;
    settings.SetMarginTop(inches(page.margin_top))?;
    settings.SetMarginBottom(inches(page.margin_bottom))?;
    // The page brings the other half, as on macOS.
    settings.SetMarginRight(inches(page.margin_right) / 2.0)?;
    settings.SetMarginLeft(inches(page.margin_left) / 2.0)?;
    // Needed for highlighted text.
    settings.SetShouldPrintBackgrounds(true)?;
    settings.SetShouldPrintHeaderAndFooter(false)
}

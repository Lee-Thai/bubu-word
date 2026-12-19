use std::ffi::c_void;
use std::path::{Path, PathBuf};
use std::sync::mpsc::Sender;

use bubu_docx_model::PageSetup;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject, ProtocolObject};
use objc2::{define_class, msg_send, sel, AnyThread};
use objc2_app_kit::{
    NSPaperOrientation, NSPrintInfo, NSPrintJobSavingURL, NSPrintOperation, NSPrintSaveJob,
    NSWindow,
};
use objc2_foundation::{NSCopying, NSSize, NSString, NSURL};
use objc2_web_kit::WKWebView;
use tauri::WebviewWindow;

define_class!(
    // SAFETY: NSObject has no subclassing requirements, and there is no state.
    #[unsafe(super(NSObject))]
    #[name = "BubuPrintDelegate"]
    struct PrintDelegate;

    impl PrintDelegate {
        #[unsafe(method(printOperationDidRun:success:contextInfo:))]
        fn did_run(&self, _operation: &NSPrintOperation, success: bool, context: *mut c_void) {
            // SAFETY: `run` passes a boxed sender, and AppKit calls this once per job.
            let done = unsafe { Box::from_raw(context.cast::<Sender<bool>>()) };
            let _ = done.send(success);
        }
    }
);

pub fn show_print_dialog(window: &WebviewWindow, page: PageSetup) -> tauri::Result<()> {
    run(window, page, None)
}

/// Writes a PDF and reports on `done` whether that worked.
pub fn write_pdf(
    window: &WebviewWindow,
    page: PageSetup,
    path: &Path,
    done: Sender<bool>,
) -> tauri::Result<()> {
    run(window, page, Some((path.to_owned(), done)))
}

fn run(
    window: &WebviewWindow,
    page: PageSetup,
    pdf: Option<(PathBuf, Sender<bool>)>,
) -> tauri::Result<()> {
    window.with_webview(move |webview| {
        // SAFETY: Tauri runs this on the main thread with live pointers of these types.
        unsafe {
            let view = &*webview.inner().cast::<WKWebView>();
            let window = &*webview.ns_window().cast::<NSWindow>();
            let info = print_info(page);
            if let Some((path, _)) = &pdf {
                save_to(&info, path);
            }
            let operation = view.printOperationWithPrintInfo(&info);
            // WebKit prints in another process and needs the main thread meanwhile.
            operation.setCanSpawnSeparateThread(true);
            operation.setShowsPrintPanel(pdf.is_none());
            operation.setShowsProgressPanel(pdf.is_none());

            let Some((_, done)) = pdf else {
                operation.runOperationModalForWindow_delegate_didRunSelector_contextInfo(
                    window,
                    None,
                    None,
                    std::ptr::null_mut(),
                );
                return;
            };
            let delegate: Retained<PrintDelegate> = msg_send![PrintDelegate::alloc(), init];
            operation.runOperationModalForWindow_delegate_didRunSelector_contextInfo(
                window,
                Some(&delegate),
                Some(sel!(printOperationDidRun:success:contextInfo:)),
                Box::into_raw(Box::new(done)).cast(),
            );
            // AppKit does not keep the delegate alive. It is an empty object, so leak it.
            std::mem::forget(delegate);
        }
    })
}

fn print_info(page: PageSetup) -> Retained<NSPrintInfo> {
    let points = |twips: u32| f64::from(twips) / 20.0;
    let info = NSPrintInfo::sharedPrintInfo().copy();
    info.setOrientation(if page.width > page.height {
        NSPaperOrientation::Landscape
    } else {
        NSPaperOrientation::Portrait
    });
    info.setPaperSize(NSSize::new(points(page.width), points(page.height)));
    info.setTopMargin(points(page.margin_top));
    info.setBottomMargin(points(page.margin_bottom));
    // The page brings the other half. WebKit cuts off what is printed into the margins,
    // such as the sides of a frame around a paragraph. Without any margin, AppKit puts in
    // the one of the printer and the text changes its size.
    info.setRightMargin(points(page.margin_right) / 2.0);
    info.setLeftMargin(points(page.margin_left) / 2.0);
    info.setHorizontallyCentered(false);
    info.setVerticallyCentered(false);
    info
}

/// # Safety
/// Must run on the main thread.
unsafe fn save_to(info: &NSPrintInfo, path: &Path) {
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    let url: &AnyObject = &url;
    info.setJobDisposition(NSPrintSaveJob);
    let key: &ProtocolObject<dyn NSCopying> = ProtocolObject::from_ref(NSPrintJobSavingURL);
    info.dictionary().setObject_forKey(url, key);
}

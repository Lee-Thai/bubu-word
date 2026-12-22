import type { EditorView } from "@tiptap/pm/view";
import { type Pixels, readClipboardImage, readClipboardRtfImages } from "../../../ipc/image";
import { readClipboard } from "../../../ipc/system";
import { vi } from "../../../shared/i18n/vi";
import { showError, showMessage } from "../../../shared/state/errorDialog";
import { pixelsToBlob } from "./convert";
import { adoptPictures, hasForeignPictures, insertPictures, roomAt } from "./insert";

/** Webviews do not know the type of every picture file. */
export const isPicture = (file: File) =>
  file.type.startsWith("image/") || /\.(heic|heif|tiff?|webp|bmp)$/i.test(file.name);

const bodyText = (html: string) =>
  new DOMParser().parseFromString(html, "text/html").body.textContent!.trim();

/** Inserts pictures and tells the user when that fails. */
export async function addPictures(view: EditorView, blobs: Blob[], failed: string) {
  try {
    await insertPictures(view, blobs);
  } catch (error) {
    showError(failed, error);
  }
}

export async function pastePixels(view: EditorView, pixels: Pixels) {
  await addPictures(view, [await pixelsToBlob(pixels)], vi.image.pasteFailed);
}

/** Pastes HTML with the pictures in it. */
export async function pasteRichHtml(view: EditorView, html: string) {
  if (!hasForeignPictures(html)) {
    view.pasteHTML(html);
    return;
  }
  // A picture copied from a web page comes as a link, and as pixels next to it.
  if (!bodyText(html) && !html.includes("data:image/")) {
    const pixels = await readClipboardImage().catch(() => null);
    if (view.isDestroyed) return;
    if (pixels) return pastePixels(view, pixels);
  }
  const fromOffice = html.includes("urn:schemas-microsoft-com:office");
  const copied = fromOffice ? await readClipboardRtfImages().catch(() => []) : [];
  const adopted = await adoptPictures(html, roomAt(view.state.selection.$from), copied);
  if (view.isDestroyed) return;
  view.pasteHTML(adopted.html);
  if (adopted.error) showError(vi.image.pasteFailed, adopted.error);
  // Web pages are full of small pictures nobody misses. A document is different.
  else if (adopted.missing > 0 && fromOffice) {
    showMessage(vi.image.pasteFailed, vi.image.copyOneByOne);
  }
}

/**
 * Pastes HTML from Word as it is in the clipboard. The webview takes parts of it out,
 * links to pictures among them.
 */
async function pasteFromWord(view: EditorView, cleaned: string) {
  const raw = await readClipboard().catch(() => null);
  if (view.isDestroyed) return;
  const usable = raw?.html && hasForeignPictures(raw.html);
  await pasteRichHtml(view, usable ? raw.html! : cleaned);
}

/** Takes over pasting when the clipboard holds pictures. */
export function handlePicturePaste(view: EditorView, event: ClipboardEvent): boolean {
  const data = event.clipboardData;
  if (!data) return false;
  const html = data.getData("text/html");
  const files = [...data.files].filter(isPicture);
  // Copied text often comes with a picture of itself. Only a picture alone counts.
  if (files.length > 0 && (!html || (!bodyText(html) && hasForeignPictures(html)))) {
    void addPictures(view, files, vi.image.pasteFailed);
    return true;
  }
  if (!html) return false;
  if (/class="?Mso|mso-/.test(html)) {
    void pasteFromWord(view, html);
    return true;
  }
  if (!hasForeignPictures(html)) return false;
  void pasteRichHtml(view, html);
  return true;
}

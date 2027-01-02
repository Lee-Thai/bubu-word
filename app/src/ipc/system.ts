import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const appVersion = () => invoke<string>("app_version");

export const quit = () => invoke<void>("quit");

export const listFonts = () => invoke<string[]>("list_fonts");

/** Opens a web or mail address in the app the system uses for it. */
export const openLink = (url: string) => invoke<void>("open_link", { url });

export const readClipboard = () =>
  invoke<{ html: string | null; text: string | null }>("read_clipboard");

/** Runs when the user closes the window or quits. The app waits for `quit`. */
export const onCloseRequested = (handler: () => void): Promise<UnlistenFn> =>
  listen("bubu://close-requested", handler);

/** Runs when the system asks for a file, as with a double click on it. */
export const onFileWaiting = (handler: () => void): Promise<UnlistenFn> =>
  listen("bubu://file-waiting", handler);

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const appVersion = () => invoke<string>("app_version");

export const quit = () => invoke<void>("quit");

export const listFonts = () => invoke<string[]>("list_fonts");

export const readClipboard = () =>
  invoke<{ html: string | null; text: string | null }>("read_clipboard");

/** Runs when the user closes the window or quits. The app waits for `quit`. */
export const onCloseRequested = (handler: () => void): Promise<UnlistenFn> =>
  listen("bubu://close-requested", handler);

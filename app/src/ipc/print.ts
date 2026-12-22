import { invoke } from "@tauri-apps/api/core";
import type { PageSetup } from "./types";

/**
 * Turns the sheets the webview has laid out into a PDF. Asks where to save it, or sends it
 * to the printer when there is no name. Nothing happens when the user cancels.
 */
export const printPages = (args: { page: PageSetup; suggestedName: string | null }) =>
  invoke<void>("print_pages", args);

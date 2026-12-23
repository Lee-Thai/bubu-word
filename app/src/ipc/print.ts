import { invoke } from "@tauri-apps/api/core";
import type { PageSetup } from "./types";

/**
 * Turns the sheets the webview has laid out into a PDF. Asks where to save it, or sends it
 * to the printer when there is no name. `sizes` are those of the pages, which can be
 * smaller than the paper. Nothing happens when the user cancels.
 */
export const printPages = (args: {
  page: PageSetup;
  sizes: [number, number][];
  suggestedName: string | null;
}) =>
  invoke<void>("print_pages", args);

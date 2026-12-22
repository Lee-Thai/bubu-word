import { invoke } from "@tauri-apps/api/core";
import type { PageSetup } from "./types";

export const printDocument = (page: PageSetup) => invoke<void>("print_document", { page });

/**
 * Prints the text to a PDF and resolves to the number of pages. Asks where to save first,
 * or keeps it for the printer when there is no name. Resolves to null when the user cancels.
 */
export const startPdf = (args: { page: PageSetup; suggestedName: string | null }) =>
  invoke<number | null>("start_pdf", args);

/** Adds the headers the page shows now, if there are any, and saves or prints the PDF. */
export const finishPdf = (args: { page: PageSetup; headers: PageSetup | null }) =>
  invoke<void>("finish_pdf", args);

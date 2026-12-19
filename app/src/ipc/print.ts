import { invoke } from "@tauri-apps/api/core";
import type { PageSetup } from "./types";

export const printDocument = (page: PageSetup) => invoke<void>("print_document", { page });

/** Asks where to save. Resolves to false when the user cancels. */
export const exportPdf = (args: { page: PageSetup; suggestedName: string }) =>
  invoke<boolean>("export_pdf", args);

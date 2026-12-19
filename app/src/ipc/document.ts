import { invoke } from "@tauri-apps/api/core";
import type { DocxDocument } from "./types";

export interface OpenedDocument {
  name: string | null;
  document: DocxDocument;
}

export const newDocument = () => invoke<OpenedDocument>("new_document");

/** Shows the open dialog. Resolves to null when the user cancels. */
export const openDocument = () => invoke<OpenedDocument | null>("open_document");

export const saveDocument = (args: {
  document: DocxDocument;
  saveAs: boolean;
  suggestedName: string;
}) => invoke<{ name: string } | null>("save_document", args);

export const exportText = (args: { document: DocxDocument; suggestedName: string }) =>
  invoke<boolean>("export_text", args);

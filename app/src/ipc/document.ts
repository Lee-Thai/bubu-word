import { invoke } from "@tauri-apps/api/core";
import type { DocxDocument } from "./types";

export type LostPart = "comments" | "shapes" | "objects";

export interface OpenedDocument {
  name: string | null;
  /** The name is that of a .doc file. Saving writes a new .docx file instead. */
  isOld: boolean;
  /** What that file had and the document does not. */
  lost: LostPart[];
  document: DocxDocument;
}

export const newDocument = () => invoke<OpenedDocument>("new_document");

/** Shows the open dialog. Resolves to null when the user cancels. */
export const openDocument = () => invoke<OpenedDocument | null>("open_document");

/** Opens the file the system asked for. Resolves to null when there is none. */
export const openWaitingFile = () => invoke<OpenedDocument | null>("open_waiting_file");

export const saveDocument = (args: {
  document: DocxDocument;
  saveAs: boolean;
  suggestedName: string;
}) => invoke<{ name: string } | null>("save_document", args);

export const exportText = (args: { document: DocxDocument; suggestedName: string }) =>
  invoke<boolean>("export_text", args);

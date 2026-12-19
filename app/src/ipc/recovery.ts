import { invoke } from "@tauri-apps/api/core";
import type { OpenedDocument } from "./document";
import type { DocxDocument } from "./types";

export interface RecoverableDocument {
  id: string;
  name: string;
  /** Milliseconds since the Unix epoch. */
  savedAt: number;
}

export const autosave = (document: DocxDocument, name: string) =>
  invoke<void>("autosave", { document, name });

export const clearAutosave = () => invoke<void>("clear_autosave");

export const findRecovery = () => invoke<RecoverableDocument | null>("find_recovery");

export const restoreRecovery = (id: string) =>
  invoke<OpenedDocument>("restore_recovery", { id });

export const discardRecovery = (id: string) => invoke<void>("discard_recovery", { id });

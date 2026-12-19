import { create } from "zustand";
import type { RecoverableDocument } from "../../ipc/recovery";
import type { DocxDocument } from "../../ipc/types";

export type UnsavedAnswer = "save" | "discard" | "cancel";

interface DocumentStore {
  /** Document as it was opened. Later edits live in the editor. */
  document: DocxDocument | null;
  /** Set while asking what to do with unsaved changes. */
  askUnsaved: ((answer: UnsavedAnswer) => void) | null;
  recoverable: RecoverableDocument | null;
  error: { title: string; message: string } | null;
}

export const useDocumentStore = create<DocumentStore>(() => ({
  document: null,
  askUnsaved: null,
  recoverable: null,
  error: null,
}));

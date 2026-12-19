import type { Editor } from "@tiptap/react";
import { create } from "zustand";
import type { DocxDocument } from "../../ipc/types";

interface EditorBridge {
  editor: Editor | null;
  /** Reads the current document out of the editor, ready for Rust. */
  readDocument: (() => DocxDocument) | null;
  connect: (editor: Editor, readDocument: () => DocxDocument) => void;
  disconnect: (editor: Editor) => void;
}

/** Lets other features reach the editor without importing the editor feature. */
export const useEditorBridge = create<EditorBridge>((set, get) => ({
  editor: null,
  readDocument: null,
  connect: (editor, readDocument) => set({ editor, readDocument }),
  disconnect: (editor) => {
    if (get().editor === editor) set({ editor: null, readDocument: null });
  },
}));

import type { Editor } from "@tiptap/react";
import { create } from "zustand";
import type { DocxDocument, PageSetup } from "../../ipc/types";

/** Sheets with only the headers and footers, to be printed over the text. */
export interface HeaderSheets {
  page: PageSetup;
  remove: () => void;
}

interface Connection {
  /** Reads the current document out of the editor, ready for Rust. */
  readDocument: () => DocxDocument;
  /** Lays out headers for that many pages. Returns null when the document has none. */
  layOutHeaders: (count: number) => Promise<HeaderSheets | null>;
  /** Brings tables of contents up to date, unless nothing was edited yet. */
  updateToc: () => void;
}

interface EditorBridge {
  /** Where the cursor is: the text, or the header or footer that is being edited. */
  editor: Editor | null;
  /** The text of the document. */
  body: Editor | null;
  readDocument: Connection["readDocument"] | null;
  layOutHeaders: Connection["layOutHeaders"] | null;
  updateToc: Connection["updateToc"] | null;
  connect: (body: Editor, connection: Connection) => void;
  disconnect: (body: Editor) => void;
  /** Points the tools to another editor. Null goes back to the text. */
  use: (editor: Editor | null) => void;
}

/** Lets other features reach the editor without importing the editor feature. */
export const useEditorBridge = create<EditorBridge>((set, get) => ({
  editor: null,
  body: null,
  readDocument: null,
  layOutHeaders: null,
  updateToc: null,
  connect: (body, connection) => set({ editor: body, body, ...connection }),
  disconnect: (body) => {
    if (get().body !== body) return;
    set({ editor: null, body: null, readDocument: null, layOutHeaders: null, updateToc: null });
  },
  use: (editor) => set({ editor: editor ?? get().body }),
}));

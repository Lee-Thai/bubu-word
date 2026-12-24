import type { Editor } from "@tiptap/react";
import { create } from "zustand";
import type { DocxDocument, PageSetup } from "../../ipc/types";

/** All pages as they go on paper. They are only shown while printing. */
export interface PrintSheets {
  /** The paper, with the margins the sheets leave to the printer. */
  page: PageSetup;
  /** Width and height of every page, in twips. No larger than the paper. */
  sizes: [number, number][];
  remove: () => void;
}

interface Connection {
  /** Reads the current document out of the editor, ready for Rust. */
  readDocument: () => DocxDocument;
  /** Resolves when the pages fit the text. */
  settlePages: () => Promise<void>;
  /** Index of the page in the middle of the window. */
  visiblePage: () => number;
  /** Returns null while there is nothing to print. */
  layOutSheets: () => Promise<PrintSheets | null>;
  /** Brings tables of contents up to date, unless nothing was edited yet. */
  updateToc: () => void;
}

interface EditorBridge {
  /** Where the cursor is: the text, or the header or footer that is being edited. */
  editor: Editor | null;
  /** The text of the document. */
  body: Editor | null;
  readDocument: Connection["readDocument"] | null;
  settlePages: Connection["settlePages"] | null;
  visiblePage: Connection["visiblePage"] | null;
  layOutSheets: Connection["layOutSheets"] | null;
  updateToc: Connection["updateToc"] | null;
  connect: (body: Editor, connection: Connection) => void;
  disconnect: (body: Editor) => void;
  /** Points the tools to another editor. Null goes back to the text. */
  use: (editor: Editor | null) => void;
}

const NOTHING = {
  readDocument: null,
  settlePages: null,
  visiblePage: null,
  layOutSheets: null,
  updateToc: null,
};

/** Lets other features reach the editor without importing the editor feature. */
export const useEditorBridge = create<EditorBridge>((set, get) => ({
  editor: null,
  body: null,
  ...NOTHING,
  connect: (body, connection) => set({ editor: body, body, ...connection }),
  disconnect: (body) => {
    if (get().body !== body) return;
    set({ editor: null, body: null, ...NOTHING });
  },
  use: (editor) => set({ editor: editor ?? get().body }),
}));

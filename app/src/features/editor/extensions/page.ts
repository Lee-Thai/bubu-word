import { Node } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { fieldKind } from "../../../shared/document/headers";
import type { Layout } from "../../../shared/state/region";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    page: {
      /** Changes paper, margins, headers and footers of the document. */
      setLayout: (change: Partial<Layout>) => ReturnType;
      /** Number of the page, or number of pages, at the cursor. */
      insertPageField: (code: "PAGE" | "NUMPAGES") => ReturnType;
    };
  }
}

/**
 * The document itself. Page and headers are its attributes, so undo covers them as well.
 * Headers are edited with the same schema, and have neither.
 */
export const PagedDocument = Node.create({
  name: "doc",
  topNode: true,
  content: "block+",

  addAttributes: () => ({
    page: { default: null, rendered: false },
    headers: { default: null, rendered: false },
  }),

  addCommands: () => ({
    setLayout:
      (change) =>
      ({ tr, dispatch }) => {
        if (!dispatch) return true;
        // A step of its own to undo, not part of what was typed before.
        closeHistory(tr);
        for (const [name, value] of Object.entries(change)) {
          if (value !== tr.doc.attrs[name]) tr.setDocAttribute(name, value);
        }
        return true;
      },
  }),
});

/** A page number or the number of pages. What it shows comes from `regions.css`. */
export const PageField = Node.create({
  name: "pageField",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes: () => ({
    code: {
      default: "PAGE",
      parseHTML: (el) => el.getAttribute("data-page-field"),
      renderHTML: ({ code }) => ({ "data-page-field": code }),
    },
    text: {
      default: "1",
      parseHTML: (el) => el.getAttribute("data-text") ?? "1",
      renderHTML: ({ text }) => ({ "data-text": text }),
    },
  }),

  // Other field codes could read files, so nothing else is taken from the clipboard.
  parseHTML: () => [
    {
      tag: "span[data-page-field]",
      priority: 100,
      getAttrs: (el) => (fieldKind(el.getAttribute("data-page-field")!) ? null : false),
    },
  ],

  renderHTML: ({ node, HTMLAttributes }) => [
    "span",
    { ...HTMLAttributes, class: "page-field", "data-kind": fieldKind(node.attrs.code) },
  ],

  renderText: ({ node }) => node.attrs.text,

  addCommands() {
    return {
      insertPageField:
        (code) =>
        ({ tr, dispatch }) => {
          // Keeps the formatting at the cursor.
          if (dispatch) tr.replaceSelectionWith(this.type.create({ code }), true);
          return true;
        },
    };
  },
});

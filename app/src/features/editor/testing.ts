import { Editor } from "@tiptap/react";
import { onTestFinished } from "vitest";
import type { DocxBlock, DocxDocument, DocxStyle } from "../../ipc/types";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { contentToBlocks } from "./contentToDocx";
import { docxToContent } from "./docxToContent";
import { BORDER_SIDES } from "../../shared/document/tables";
import { documentExtensions } from "./extensions";
import { pasteProps } from "./pasteHtml";

const style = (id: string, name: string, rest: Partial<DocxStyle> = {}): DocxStyle => ({
  id,
  name,
  kind: "paragraph",
  isDefault: false,
  paragraph: {},
  run: { font: "Arial", size: 24 },
  ...rest,
});

export const testDocument = (blocks: DocxBlock[]): DocxDocument => ({
  blocks,
  styles: [
    style("Normal", "Normal", { isDefault: true }),
    style("u1", "heading 1", { run: { font: "Arial", size: 32, bold: true } }),
    style("Quote", "Quote"),
    style("Siuktni", "Hyperlink", {
      kind: "character",
      run: { color: "0563C1", underline: "single" },
    }),
  ],
  tableStyles: [
    {
      id: "LiBang",
      name: "Table Grid",
      isDefault: false,
      borders: Object.fromEntries(
        BORDER_SIDES.map((side) => [side, { style: "single", size: 4 }]),
      ),
      cellMargins: { top: 0, left: 108, bottom: 0, right: 108 },
      paragraph: { spaceAfter: 0 },
      run: { font: "Arial", size: 24 },
    },
  ],
  numbering: [],
  page: {
    width: 11906, height: 16838,
    marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1440,
    gutter: 0, headerDistance: 708, footerDistance: 708, titlePage: false,
    numberFormat: "decimal",
  },
  headers: [],
  evenAndOdd: false,
  tablesOutdented: false,
  defaultTab: 720,
  spacingAdded: false,
});

export const textBlock = (text: string): DocxBlock => ({
  type: "paragraph",
  props: {},
  content: text ? [{ type: "text", text, props: {} }] : [],
});

/** An editor without a window, for the running test. */
export function openInEditor(doc: DocxDocument) {
  useDocumentInfo.getState().load(doc);
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: documentExtensions,
    content: docxToContent(doc),
    editorProps: pasteProps,
    enableContentCheck: true,
    onContentError: ({ error }) => {
      throw error;
    },
  });
  // ProseMirror reads the DOM again a moment after a change, when jsdom may be gone.
  onTestFinished(() => editor.destroy());
  return { editor, blocks: () => contentToBlocks(editor.getJSON()) };
}

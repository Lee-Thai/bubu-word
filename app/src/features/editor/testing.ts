import { Editor } from "@tiptap/react";
import type { DocxBlock, DocxDocument, DocxStyle } from "../../ipc/types";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { contentToBlocks } from "./contentToDocx";
import { docxToContent } from "./docxToContent";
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
  ],
  numbering: [],
  page: {
    width: 11906, height: 16838,
    marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1440,
  },
});

export const textBlock = (text: string): DocxBlock => ({
  type: "paragraph",
  props: {},
  content: text ? [{ type: "text", text, props: {} }] : [],
});

/** An editor without a window, for tests. */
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
  return { editor, blocks: () => contentToBlocks(editor.getJSON()) };
}

import { useEffect, useMemo } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { DocxDocument, PageSetup } from "../../ipc/types";
import { TWIPS_PER_POINT, twipsToPx } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { contentToBlocks } from "./contentToDocx";
import { docxToContent } from "./docxToContent";
import { documentExtensions } from "./extensions";
import { pasteProps } from "./pasteHtml";
import { styleSheet } from "./styleSheet";
import "./editor.css";

interface Props {
  document: DocxDocument;
  zoom: number;
  onChange: () => void;
}

/** Paper for the print dialog on Windows. WebKit uses the print job set up in Rust. */
function pageRule(page: PageSetup): string {
  const { width, height, marginTop, marginRight, marginBottom, marginLeft } = page;
  const points = (...twips: number[]) => twips.map((t) => `${t / TWIPS_PER_POINT}pt`).join(" ");
  return `\n@page { size: ${points(width, height)}; margin: ${points(marginTop, marginRight, marginBottom, marginLeft)}; }`;
}

/**
 * The page. Mount it with a new `key` for every document, so undo history never
 * reaches back into the previous one.
 */
export function DocumentEditor({ document: doc, zoom, onChange }: Props) {
  const editor = useEditor({
    extensions: documentExtensions,
    content: docxToContent(doc),
    autofocus: "start",
    // Never show a partly loaded document: saving it would lose the rest.
    enableContentCheck: true,
    onContentError: ({ error }) => {
      throw error;
    },
    enableInputRules: false,
    enablePasteRules: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "doc-content",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": vi.editor.label,
        lang: "vi",
        spellcheck: "false",
      },
      ...pasteProps,
    },
    onUpdate: onChange,
  });
  const { connect, disconnect } = useEditorBridge();

  useEffect(() => {
    if (!editor) return;
    connect(editor, () => {
      const { styles, tableStyles, numbering, page, tablesOutdented } = useDocumentInfo.getState();
      const blocks = contentToBlocks(editor.getJSON());
      return { blocks, styles, tableStyles, numbering, page: page!, tablesOutdented };
    });
    return () => disconnect(editor);
  }, [editor, connect, disconnect]);

  const css = useMemo(() => styleSheet(doc.styles, doc.tableStyles) + pageRule(doc.page), [doc]);
  const { page } = doc;

  return (
    <div
      className="page"
      style={{
        zoom,
        width: twipsToPx(page.width),
        minHeight: twipsToPx(page.height),
        paddingTop: twipsToPx(page.marginTop),
        paddingRight: twipsToPx(page.marginRight),
        paddingBottom: twipsToPx(page.marginBottom),
        paddingLeft: twipsToPx(page.marginLeft),
      }}
      onMouseDown={(e) => {
        // A click on the paper below the text goes to the end, as in Word.
        if (e.target !== e.currentTarget || !editor) return;
        e.preventDefault();
        editor.commands.focus("end");
      }}
    >
      <style>{css}</style>
      <EditorContent editor={editor} />
    </div>
  );
}

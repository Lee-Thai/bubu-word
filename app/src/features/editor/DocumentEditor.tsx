import { useEffect, useMemo } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { DocxDocument } from "../../ipc/types";
import { twipsToPx } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { contentToBlocks } from "./contentToDocx";
import { docxToContent } from "./docxToContent";
import { documentExtensions } from "./extensions";
import { flattenPastedHtml } from "./pasteHtml";
import { styleSheet } from "./styleSheet";
import "./editor.css";

interface Props {
  document: DocxDocument;
  zoom: number;
  onChange: () => void;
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
      transformPastedHTML: flattenPastedHtml,
    },
    onUpdate: onChange,
  });
  const { connect, disconnect } = useEditorBridge();

  useEffect(() => {
    if (!editor) return;
    connect(editor, () => {
      const { styles, numbering, page } = useDocumentInfo.getState();
      return { blocks: contentToBlocks(editor.getJSON()), styles, numbering, page: page! };
    });
    return () => disconnect(editor);
  }, [editor, connect, disconnect]);

  const css = useMemo(() => styleSheet(doc.styles), [doc]);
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

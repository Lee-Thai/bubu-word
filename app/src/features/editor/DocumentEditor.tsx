import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { DocxDocument, PageSetup } from "../../ipc/types";
import { TWIPS_PER_POINT, twipsToPx } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { effectivePage, firstPageExtra, usePageRoom } from "../../shared/state/pageRoom";
import { useFormatPainter } from "../../shared/state/painter";
import { currentHeaders, enterRegion, leaveRegion, REPORTED, useRegion } from "../../shared/state/region";
import { contentToBlocks } from "./contentToDocx";
import { docxToContent } from "./docxToContent";
import { documentExtensions } from "./extensions";
import { pasteProps } from "./pasteHtml";
import { Regions } from "./regions/Regions";
import { layOutHeaders } from "./regions/sheets";
import { usePageCount } from "./regions/usePageCount";
import { styleSheet } from "./styleSheet";
import { updateToc } from "./toc/update";
import "./editor.css";

interface Props {
  document: DocxDocument;
  zoom: number;
  onChange: () => void;
}

/**
 * Paper for printing. WebKit takes its size and margins from the print job set up in Rust,
 * the print dialog on Windows from here. Half of the side margins is padding of the page,
 * so that frames around text can reach into them. The width is needed for the right scale:
 * WebKit lays a page out too narrow and enlarges it, unless the content needs more room.
 */
function pageRule(page: PageSetup): string {
  const { width, height, marginTop, marginRight, marginBottom, marginLeft } = page;
  const points = (...twips: number[]) => twips.map((t) => `${t / TWIPS_PER_POINT}pt`).join(" ");
  const margins = points(marginTop, marginRight / 2, marginBottom, marginLeft / 2);
  const padding = points(0, marginRight / 2, 0, marginLeft / 2);
  const inner = points(width - marginRight / 2 - marginLeft / 2);
  return `
@page { size: ${points(width, height)}; margin: ${margins}; }
@media print { .page { width: ${inner} !important; padding: ${padding} !important; } }`;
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
    // Otherwise leaving a header would ask to save again what was saved meanwhile.
    onUpdate: ({ transaction }) => void (transaction.getMeta(REPORTED) || onChange()),
    onTransaction: ({ editor }) => {
      const { page, headers } = editor.state.doc.attrs;
      const info = useDocumentInfo.getState();
      if (page !== info.page || headers !== info.headers) {
        useDocumentInfo.setState({ page, headers });
      }
    },
  });
  const { connect, disconnect } = useEditorBridge();
  const region = useRegion((s) => s.active);

  useEffect(() => {
    if (!editor) return;
    connect(editor, {
      readDocument: () => {
        updateToc(editor.view);
        const { styles, tableStyles, numbering, page, evenAndOdd, tablesOutdented, defaultTab, spacingAdded } =
          useDocumentInfo.getState();
        return {
          blocks: contentToBlocks(editor.getJSON()), styles, tableStyles, numbering,
          page: page!, headers: currentHeaders(), evenAndOdd, tablesOutdented,
          defaultTab, spacingAdded,
        };
      },
      layOutHeaders,
      updateToc: () => updateToc(editor.view),
    });
    useRegion.setState({ active: null, read: null });
    useFormatPainter.getState().stop();
    return () => disconnect(editor);
  }, [editor, connect, disconnect]);

  const inRegion = region !== null;
  const wasInRegion = useRef(false);
  useEffect(() => {
    editor?.setEditable(!inRegion, false);
    // Back to the text, unless leaving was only a side effect of going somewhere else.
    if (wasInRegion.current && !inRegion && !document.activeElement?.closest("input")) {
      editor?.view.focus();
    }
    wasInRegion.current = inRegion;
  }, [editor, inRegion]);

  const setup = useDocumentInfo((s) => s.page) ?? doc.page;
  const { header, firstHeader, footer } = usePageRoom();
  const page = useMemo(() => effectivePage(setup, header, footer), [setup, header, footer]);
  const extra = firstPageExtra(setup, header, firstHeader, footer);
  usePageCount(editor, page, extra);
  const styles = useMemo(() => styleSheet(doc.styles, doc.tableStyles), [doc]);

  /** The margin a click went to, unless it hit the text. */
  const marginAt = (e: MouseEvent) => {
    const paper = e.currentTarget.getBoundingClientRect();
    const scale = page.width / paper.width;
    if ((e.clientY - paper.top) * scale < page.marginTop + extra) return "header";
    return (paper.bottom - e.clientY) * scale < page.marginBottom ? "footer" : null;
  };

  return (
    <div
      className="page"
      data-region={region?.region}
      style={
        {
          zoom,
          width: twipsToPx(page.width),
          minHeight: twipsToPx(page.height),
          paddingTop: twipsToPx(page.marginTop),
          paddingRight: twipsToPx(page.marginRight),
          paddingBottom: twipsToPx(page.marginBottom),
          paddingLeft: twipsToPx(page.marginLeft),
          "--edge-top": `${twipsToPx(page.marginTop + extra)}px`,
          "--edge-bottom": `${twipsToPx(page.marginBottom)}px`,
        } as CSSProperties
      }
      onMouseDown={(e) => {
        const inText = (e.target as Element).closest('.doc-content[contenteditable="true"]');
        if (inText || !editor) return;
        // Neither the margins nor what is in the background take the cursor away.
        e.preventDefault();
        if (region || marginAt(e)) return;
        // A click on the paper below the text goes to the end, as in Word.
        if (e.clientY > editor.view.dom.getBoundingClientRect().bottom) editor.commands.focus("end");
      }}
      onDoubleClick={(e) => {
        const margin = marginAt(e);
        if (margin && margin !== region?.region) enterRegion(margin);
        else if (!margin) leaveRegion();
      }}
    >
      <style>{styles + pageRule(page)}</style>
      <Regions page={setup} onChange={onChange} />
      <EditorContent
        className="page-text"
        style={{ paddingTop: twipsToPx(extra) }}
        editor={editor}
      />
    </div>
  );
}

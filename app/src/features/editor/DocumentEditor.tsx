import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { DocxDocument } from "../../ipc/types";
import { pageAt, pageBoxes } from "../../shared/document/pageBoxes";
import { imageFormat } from "../../shared/document/images";
import { twipsToPx } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { effectivePage, firstPageExtra, usePageRoom } from "../../shared/state/pageRoom";
import { useUi } from "../../shared/state/ui";
import { useFormatPainter } from "../../shared/state/painter";
import { currentHeaders, enterRegion, leaveRegion, REPORTED, useRegion } from "../../shared/state/region";
import { contentToBlocks } from "./contentToDocx";
import { docxToContent } from "./docxToContent";
import { documentExtensions } from "./extensions";
import { pictureBehind } from "./floats/behind";
import { pasteProps } from "./pasteHtml";
import { layOutSheets } from "./pages/sheets";
import { textAreas } from "./pages/textAreas";
import { usePages, visiblePage } from "./pages/usePages";
import { PageFrames } from "./regions/PageFrames";
import { Regions } from "./regions/Regions";
import { styleSheet } from "./styleSheet";
import { updateToc } from "./toc/update";
import "./editor.css";

interface Props {
  document: DocxDocument;
  zoom: number;
  onChange: () => void;
}

/**
 * The pages. Mount them with a new `key` for every document, so undo history never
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

  const setup = useDocumentInfo((s) => s.page) ?? doc.page;
  const evenAndOdd = useDocumentInfo((s) => s.evenAndOdd);
  const { header, firstHeader, footer, pages, floats } = usePageRoom();
  const page = useMemo(() => effectivePage(setup, header, footer), [setup, header, footer]);
  const extra = firstPageExtra(setup, header, firstHeader, footer);
  const boxes = useMemo(() => pageBoxes(page, extra, pages.length), [page, extra, pages.length]);
  const holes = useRef<HTMLDivElement>(null);
  const repeats = useRef<HTMLDivElement>(null);
  const layout = usePages(editor, page, extra, holes, repeats);
  const paper = useRef({ page, extra });
  paper.current = { page, extra };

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
      settlePages: async () => void (await layout.current?.settle()),
      visiblePage: () => visiblePage(editor, paper.current.page, paper.current.extra),
      layOutSheets: () => layOutSheets(layout.current?.current ?? null),
      updateToc: () => updateToc(editor.view),
    });
    useRegion.setState({ active: null, read: null });
    useFormatPainter.getState().stop();
    return () => disconnect(editor);
  }, [editor, connect, disconnect, layout]);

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

  const styles = useMemo(() => styleSheet(doc.styles, doc.tableStyles), [doc]);

  /** What is at a point of the paper: a margin, the text, or nothing between two pages. */
  const placeAt = (e: MouseEvent) => {
    const paper = e.currentTarget.getBoundingClientRect();
    const y = ((e.clientY - paper.top) * twipsToPx(page.width)) / paper.width;
    const index = pageAt(boxes, y);
    const box = boxes[index];
    if (y > box.bottom) return { index, y, area: null };
    if (y < box.textTop) return { index, y, area: "header" as const };
    return { index, y, area: y > box.textBottom ? ("footer" as const) : ("text" as const) };
  };

  /** A click on the paper below the text of a page goes to its last line, as in Word. */
  const goBelow = (e: MouseEvent, index: number) => {
    if (!editor) return;
    if (index === pages.length - 1) return void editor.commands.focus("end");
    const paper = e.currentTarget.getBoundingClientRect();
    const scale = paper.width / twipsToPx(page.width);
    const top = paper.top + (boxes[index].textTop + pages[index].used - 2) * scale;
    const at = editor.view.posAtCoords({ left: e.clientX, top });
    if (!at) return;
    const from = e.shiftKey ? editor.state.selection.anchor : at.pos;
    editor.chain().setTextSelection({ from, to: at.pos }).focus(undefined, { scrollIntoView: false }).run();
  };

  /** A free picture has the mouse for itself. */
  const isOnFloat = (e: MouseEvent) => !!(e.target as Element).closest(".floating");
  const floatBehind = (e: MouseEvent) => {
    const { editor: current } = useEditorBridge.getState();
    return current && e.button === 0 ? pictureBehind(current.view, e.clientX, e.clientY) : null;
  };

  const last = boxes[boxes.length - 1];
  return (
    <div
      className="page"
      data-region={region?.region}
      style={{ zoom, width: twipsToPx(page.width), height: last.bottom }}
      onMouseDownCapture={(e) => {
        if (isOnFloat(e)) return;
        const picture = floatBehind(e);
        if (picture) return picture.grab(e.nativeEvent);
        // A paragraph that goes on after a page break also covers the room before it. The
        // editor would go to the closest text, which can be on the next page.
        const { index, y, area } = placeAt(e);
        if (region || area !== "text" || e.button !== 0 || index === pages.length - 1) return;
        if (y <= boxes[index].textTop + pages[index].used) return;
        e.preventDefault();
        e.stopPropagation();
        goBelow(e, index);
      }}
      onMouseDown={(e) => {
        const inText = (e.target as Element).closest('.doc-content[contenteditable="true"]');
        if (inText || !editor) return;
        // Neither the margins nor what is in the background take the cursor away.
        e.preventDefault();
        const { index, y, area } = placeAt(e);
        if (region || area !== "text") return;
        if (y > boxes[index].textTop + pages[index].used) goBelow(e, index);
      }}
      onDoubleClick={(e) => {
        if (floatBehind(e)) {
          if (editor && imageFormat(editor.state)) useUi.getState().setTab("image");
          return;
        }
        const { index, area } = placeAt(e);
        const here = region?.region === area && region?.index === index;
        if (area === "text") leaveRegion();
        else if (area && !here) enterRegion(area, undefined, index);
      }}
    >
      <style>{styles}</style>
      <PageFrames page={setup} boxes={boxes} evenAndOdd={evenAndOdd} active={region} />
      <Regions page={setup} boxes={boxes} onChange={onChange} />
      <div
        className="page-text"
        style={{
          paddingLeft: twipsToPx(page.marginLeft),
          paddingRight: twipsToPx(page.marginRight),
          clipPath: textAreas({ pages, boxes }, twipsToPx(page.width), floats),
        }}
      >
        <div ref={holes} className="page-holes" aria-hidden />
        <EditorContent className="page-content" style={{ paddingTop: boxes[0].textTop }} editor={editor} />
      </div>
      <div ref={repeats} className="doc-content page-repeats" aria-hidden />
    </div>
  );
}

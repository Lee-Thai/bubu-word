import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { DocxDocument } from "../../ipc/types";
import { pageAt, pageBoxes, sectionLayouts } from "../../shared/document/pageBoxes";
import { imageFormat } from "../../shared/document/images";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { usePageRoom } from "../../shared/state/pageRoom";
import { useUi } from "../../shared/state/ui";
import { useFormatPainter } from "../../shared/state/painter";
import {
  currentSections, enterRegion, followSections, leaveRegion, REPORTED, useRegion,
} from "../../shared/state/region";
import { contentToBlocks } from "./contentToDocx";
import { docxToContent } from "./docxToContent";
import { documentExtensions } from "./extensions";
import { pictureBehind } from "./floats/behind";
import { pasteProps } from "./pasteHtml";
import { layOutSheets } from "./pages/sheets";
import { commonSides } from "./pages/sides";
import { textAreas } from "./pages/textAreas";
import { usePages } from "./pages/usePages";
import { PageFrames } from "./regions/PageFrames";
import { Regions } from "./regions/Regions";
import { styleSheet } from "./styleSheet";
import { updateToc } from "./toc/update";
import "./editor.css";
import "./opaque.css";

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
    onTransaction: ({ editor }) => followSections(editor.state),
  });
  const { connect, disconnect } = useEditorBridge();
  const region = useRegion((s) => s.active);

  const sections = useDocumentInfo((s) => s.sections);
  const evenAndOdd = useDocumentInfo((s) => s.evenAndOdd);
  const { regions, pages, floats } = usePageRoom();
  const layouts = useMemo(() => sectionLayouts(sections, regions), [sections, regions]);
  const boxes = useMemo(() => pageBoxes(layouts, pages, evenAndOdd), [layouts, pages, evenAndOdd]);
  const width = Math.max(...layouts.map((l) => l.right));
  const sides = commonSides(layouts);
  const holes = useRef<HTMLDivElement>(null);
  const repeats = useRef<HTMLDivElement>(null);
  const layout = usePages(editor, layouts, evenAndOdd, holes, repeats);

  useEffect(() => {
    if (!editor) return;
    connect(editor, {
      readDocument: () => {
        updateToc(editor.view);
        const { styles, tableStyles, numbering, evenAndOdd, tablesOutdented, defaultTab, spacingAdded } =
          useDocumentInfo.getState();
        const inner = currentSections();
        const last = inner[inner.length - 1];
        let section = 0;
        const blocks = contentToBlocks(editor.getJSON()).map((block) =>
          block.type === "opaque" && block.kind === "section"
            ? { ...block, section: inner[section++] }
            : block,
        );
        return {
          blocks, styles, tableStyles, numbering, page: last.page, headers: last.headers,
          evenAndOdd, tablesOutdented, defaultTab, spacingAdded,
        };
      },
      settlePages: async () => void (await layout.current?.settle()),
      visiblePage: () => layout.current?.pageAtHeight(window.innerHeight / 2) ?? 0,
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
    const x = ((e.clientX - paper.left) * width) / paper.width;
    const y = ((e.clientY - paper.top) * width) / paper.width;
    const index = pageAt(boxes, y);
    const box = boxes[index];
    if (y > box.bottom || x < box.left || x > box.right) return { index, y, area: null };
    if (y < box.textTop) return { index, y, area: "header" as const };
    return { index, y, area: y > box.textBottom ? ("footer" as const) : ("text" as const) };
  };

  /** A click on the paper below the text of a page goes to its last line, as in Word. */
  const goBelow = (e: MouseEvent, index: number) => {
    if (!editor) return;
    if (index === pages.length - 1) return void editor.commands.focus("end");
    const paper = e.currentTarget.getBoundingClientRect();
    const scale = paper.width / width;
    const top = paper.top + (boxes[index].textTop + pages[index].used - 2) * scale;
    const at = editor.view.posAtCoords({ left: e.clientX, top });
    if (!at) return;
    const from = e.shiftKey ? editor.state.selection.anchor : at.pos;
    editor.chain().setTextSelection({ from, to: at.pos }).focus(undefined, { scrollIntoView: false }).run();
  };

  /** Free pictures and the marks of section breaks have the mouse for themselves. */
  const hasOwnMouse = (e: MouseEvent) => !!(e.target as Element).closest(".floating, .opaque-section");
  const floatBehind = (e: MouseEvent) => {
    const { editor: current } = useEditorBridge.getState();
    return current && e.button === 0 ? pictureBehind(current.view, e.clientX, e.clientY) : null;
  };

  const last = boxes[boxes.length - 1];
  // Scaled as a picture. With `zoom`, letters get other widths and lines break elsewhere.
  return (
    <div className="page-room" style={{ width: width * zoom, height: last.bottom * zoom }}>
      <div
        className="page"
        data-region={region?.region}
        style={{ width, height: last.bottom, transform: zoom === 1 ? undefined : `scale(${zoom})` }}
        onMouseDownCapture={(e) => {
          if (hasOwnMouse(e)) return;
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
        <PageFrames sections={sections} boxes={boxes} active={region} />
        <Regions
          sections={sections}
          layouts={layouts}
          boxes={boxes}
          evenAndOdd={evenAndOdd}
          onChange={onChange}
        />
        <div
          className="page-text"
          style={{
            paddingLeft: sides.left,
            paddingRight: sides.right,
            clipPath: textAreas({ pages, boxes }, floats),
          }}
        >
          <div ref={holes} className="page-holes" aria-hidden />
          <EditorContent className="page-content" style={{ paddingTop: boxes[0].textTop }} editor={editor} />
        </div>
        <div ref={repeats} className="doc-content page-repeats" aria-hidden />
      </div>
    </div>
  );
}

import type { FlowPage } from "../../../ipc/layout";
import { pagesOf } from "../../../shared/document/page";
import { TWIPS_PER_POINT, twipsToPx } from "../../../shared/document/units";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import type { PrintSheets } from "../../../shared/state/editorBridge";
import { effectivePage, usePageRoom } from "../../../shared/state/pageRoom";
import { copyOfRegion } from "../regions/copies";
import { numberStyle } from "../regions/numbers";
import { layOutTabs, tabCss } from "../tabs/layout";
import { rowsOf } from "./flow";
import { hideOutside } from "./hideOutside";
import type { Layout } from "./layout";

/** Margin around a sheet, in twips. Without any, printers put in their own. */
const EDGE = 20;

const points = (twips: number) => `${twips / TWIPS_PER_POINT}pt`;

/** What has to be loaded by now is in memory already, so this is only for the layout. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

/** Classes that show the state of the editor. */
const STATES = ["ProseMirror-selectednode", "selectedCell", "search-match", "search-current", "page-top"];

function clean(copy: HTMLElement) {
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>(STATES.map((s) => `.${s}`).join())]) {
    el.classList.remove(...STATES);
  }
  return copy;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The rows from `first` to before `end`, as a table of the same kind. */
function copyRows(source: HTMLElement, first: number, end: number): HTMLElement {
  const table = source.matches("table") ? source : source.querySelector<HTMLElement>("table")!;
  const copy = table.cloneNode(false) as HTMLElement;
  const columns = table.querySelector(":scope > colgroup");
  if (columns) copy.append(columns.cloneNode(true));
  const body = copy.appendChild(document.createElement("tbody"));
  body.append(...rowsOf(table).slice(first, end).map((row) => clean(row.cloneNode(true) as HTMLElement)));
  return copy;
}

/** The text of one page. Paragraphs that go on elsewhere are there as a whole, but cut off. */
function textOf({ blocks, sources, pages, boxes }: Layout, index: number): HTMLElement {
  const { start, used }: FlowPage = pages[index];
  const next = pages[index + 1]?.start ?? { block: blocks.length, line: 0 };
  const text = document.createElement("div");
  text.className = "doc-content";
  let group: HTMLElement = text;
  let around: Element | null = null;

  const end = next.line > 0 ? next.block + 1 : next.block;
  for (let i = start.block; i < end; i++) {
    const [block, { dom, roomTop }] = [blocks[i], sources[i]];
    const line = i === start.block ? start.line : 0;
    let copy: HTMLElement;
    if (block.type === "table" && (line > 0 || i === next.block)) {
      copy = copyRows(dom, line, i === next.block ? next.line : block.rows.length);
    } else {
      copy = clean(dom.cloneNode(true) as HTMLElement);
      if (block.type === "paragraph" && i === start.block && index > 0) {
        // A page starts with its first line, without space above.
        const hidden = line > 0 ? sum(block.parts.flat().slice(0, line)) : 0;
        copy.style.setProperty("padding-top", `${roomTop}px`, "important");
        copy.style.setProperty("--before", "0px");
        copy.style.marginTop = `${-hidden}px`;
      }
    }
    // Lines of a table of contents need the element around them for their look.
    const parent = dom.closest(".toc");
    if (parent !== around) {
      around = parent;
      group = parent ? text.appendChild(parent.cloneNode(false) as HTMLElement) : text;
    }
    group.append(copy);
  }

  const { textTop, textBottom } = boxes[index];
  const window = document.createElement("div");
  window.className = "sheet-text";
  // Borders below the last line may still show, but not the lines of the next page.
  const divided = next.line > 0 && blocks[next.block].type === "paragraph";
  window.style.height = `${divided ? used : textBottom - textTop}px`;
  window.append(text);
  return window;
}

/**
 * Builds a sheet for every page, with its header, text and footer. `print.css` hides
 * everything else on paper. So it is the same as on the screen, line by line.
 */
export async function layOutSheets(layout: Layout | null): Promise<PrintSheets | null> {
  const { page: setup, evenAndOdd } = useDocumentInfo.getState();
  if (!setup || !layout) return null;
  const { header, footer } = usePageRoom.getState();
  const page = effectivePage(setup, header, footer);
  const inner = twipsToPx(EDGE);

  const host = document.createElement("div");
  host.className = "print-sheets";
  host.setAttribute("aria-hidden", "true");
  const rule = document.createElement("style");
  rule.textContent = `@page { size: ${points(page.width)} ${points(page.height)}; margin: ${points(EDGE)}; }`;
  host.append(rule);
  layout.pages.forEach((_, index) => {
    const sheet = document.createElement("div");
    sheet.className = "print-sheet";
    for (const [name, value] of Object.entries(numberStyle(index, layout.pages.length, setup))) {
      sheet.style.setProperty(name, value);
    }
    Object.assign(sheet.style, {
      width: points(page.width - 2 * EDGE),
      // A little less than the paper, so that rounding never starts another sheet.
      height: points(page.height - 3 * EDGE),
    });
    const sides = {
      left: `${twipsToPx(page.marginLeft) - inner}px`,
      right: `${twipsToPx(page.marginRight) - inner}px`,
    };
    const box = layout.boxes[index];
    const text = textOf(layout, index);
    Object.assign(text.style, sides, { top: `${box.textTop - box.top - inner}px` });
    sheet.append(text);
    for (const region of ["header", "footer"] as const) {
      const copy = copyOfRegion(region, pagesOf(index, setup, evenAndOdd));
      if (!copy) continue;
      const area = document.createElement("div");
      area.className = "region-copy";
      area.append(clean(copy));
      Object.assign(area.style, sides);
      if (region === "header") area.style.top = points(setup.headerDistance - EDGE);
      else area.style.bottom = points(setup.footerDistance - 2 * EDGE);
      sheet.append(area);
    }
    host.append(sheet);
  });
  document.body.append(host);
  // Page numbers have different widths, which moves tabs aligned to the right.
  layOutTabs(host.querySelectorAll<HTMLElement>(".region-copy p"), 1, (span, look) => {
    for (const [name, value] of Object.entries(tabCss(look))) span.style.setProperty(name, value);
  });
  host.querySelectorAll<HTMLElement>(".sheet-text").forEach(hideOutside);
  await settled();
  return {
    page: {
      ...page, gutter: 0,
      marginTop: EDGE, marginRight: EDGE, marginBottom: EDGE, marginLeft: EDGE,
    },
    remove: () => host.remove(),
  };
}

import type { FlowPage } from "../../../ipc/layout";
import { pagesOf } from "../../../shared/document/page";
import { TWIPS_PER_POINT, twipsToPx } from "../../../shared/document/units";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import type { PrintSheets } from "../../../shared/state/editorBridge";
import { effectivePage, usePageRoom } from "../../../shared/state/pageRoom";
import { copyOfRegion } from "../regions/copies";
import { numberStyle } from "../regions/numbers";
import { layOutTabs, tabCss } from "../tabs/layout";
import { hideOutside } from "./hideOutside";
import type { Layout } from "./layout";
import { clean, copyOf, copyPart, sum } from "./tableParts";

/** Margin around a sheet, in twips. Without any, printers put in their own. */
const EDGE = 20;

const points = (twips: number) => `${twips / TWIPS_PER_POINT}pt`;

/** What has to be loaded by now is in memory already, so this is only for the layout. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

/** The text of one page. Paragraphs that go on elsewhere are there as a whole, but cut off. */
function textOf({ blocks, sources, pages, boxes }: Layout, index: number): HTMLElement {
  const { start, used } = pages[index];
  const following: FlowPage | undefined = pages[index + 1];
  const next = following?.start ?? { block: blocks.length, line: 0 };
  const text = document.createElement("div");
  text.className = "doc-content";
  let group: HTMLElement = text;
  let around: Element | null = null;

  const divided = next.line > 0 || following?.divided;
  const end = divided ? next.block + 1 : next.block;
  for (let i = start.block; i < end; i++) {
    const [block, { dom, roomTop }] = [blocks[i], sources[i]];
    const line = i === start.block ? start.line : 0;
    let copy: HTMLElement;
    const goesOn = i === start.block && (line > 0 || pages[index].cuts.length > 0);
    if (block.type === "table" && (goesOn || i === next.block)) {
      copy = copyPart(sources[i], block, goesOn ? pages[index] : null, i === next.block ? following : null);
    } else {
      copy = copyOf(dom);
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
  const inText = divided && blocks[next.block].type === "paragraph";
  window.style.height = `${inText ? used : textBottom - textTop}px`;
  window.append(text);
  return window;
}

/** Copies of the pictures on a page that stand in front of its text, or behind it. */
function floatsOf({ floats, boxes }: Layout, index: number, behind: boolean, inner: number) {
  const here = floats.filter((float) => float.page === index && float.behind === behind);
  return here.map(({ image, left, top }) => {
    const copy = image.box.cloneNode(true) as HTMLElement;
    copy.classList.remove("floating", "selected", "cropping");
    copy.querySelectorAll(".image-whole, .image-handles").forEach((el) => el.remove());
    const { width, height } = image.box.style;
    copy.removeAttribute("style");
    Object.assign(copy.style, {
      width, height,
      left: `${left - inner}px`,
      top: `${top - boxes[index].top - inner}px`,
    });
    return copy;
  });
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
    const [behind, before] = [true, false].map((side) => floatsOf(layout, index, side, inner));
    sheet.append(...behind, text, ...before);
    host.append(sheet);
  });
  document.body.append(host);
  // Page numbers have different widths, which moves tabs aligned to the right.
  layOutTabs(host.querySelectorAll<HTMLElement>(".region-copy p"), 1, (span, look) => {
    for (const [name, value] of Object.entries(tabCss(look))) span.style.setProperty(name, value);
  });
  host.querySelectorAll<HTMLElement>(".sheet-text, .cell-part").forEach(hideOutside);
  await settled();
  return {
    page: {
      ...page, gutter: 0,
      marginTop: EDGE, marginRight: EDGE, marginBottom: EDGE, marginLeft: EDGE,
    },
    remove: () => host.remove(),
  };
}

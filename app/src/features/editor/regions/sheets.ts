import type { Region } from "../../../ipc/types";
import { pagesOf } from "../../../shared/document/page";
import { TWIPS_PER_POINT } from "../../../shared/document/units";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import type { HeaderSheets } from "../../../shared/state/editorBridge";
import { effectivePage } from "../../../shared/state/pageRoom";
import { layOutTabs, tabCss } from "../tabs/layout";
import { numberStyle } from "./numbers";

/** Margin at the top and bottom of a sheet. Without any, printers put in their own. */
const EDGE = 20;

const points = (twips: number) => `${twips / TWIPS_PER_POINT}pt`;

/** What has to be loaded by now is in memory already, so this is only for the layout. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

function copyOf(region: Region, pages: string): HTMLElement | null {
  const source = document.querySelector(
    `.region[data-region="${region}"][data-pages="${pages}"] .doc-content`,
  );
  if (!source) return null;
  const copy = source.cloneNode(true) as HTMLElement;
  copy.removeAttribute("contenteditable");
  for (const el of copy.querySelectorAll(".ProseMirror-selectednode, .selectedCell")) {
    el.classList.remove("ProseMirror-selectednode", "selectedCell");
  }
  return copy;
}

/**
 * Lays out one sheet for every page, with nothing but its header and footer. `print.css`
 * hides everything else meanwhile.
 */
export async function layOutHeaders(count: number): Promise<HeaderSheets | null> {
  await settled();
  const { page, evenAndOdd } = useDocumentInfo.getState();
  if (!page || !document.querySelector(".region")) return null;

  const { marginLeft, marginRight } = effectivePage(page, 0, 0);
  const host = document.createElement("div");
  host.className = "header-sheets";
  // Takes the place of the margins around the text, which are set the same way.
  const rule = document.createElement("style");
  rule.textContent = `@page { margin: ${[EDGE, marginRight / 2, EDGE, marginLeft / 2].map(points).join(" ")}; }`;
  host.append(rule);
  for (let index = 0; index < count; index++) {
    const pages = pagesOf(index, page, evenAndOdd);
    const sheet = document.createElement("div");
    sheet.className = "header-sheet";
    for (const [name, value] of Object.entries(numberStyle(index, count, page))) {
      sheet.style.setProperty(name, value);
    }
    Object.assign(sheet.style, {
      width: points(page.width - marginLeft / 2 - marginRight / 2),
      // A little less than the paper, so that rounding never starts another sheet.
      height: points(page.height - 3 * EDGE),
    });
    for (const region of ["header", "footer"] as const) {
      const copy = copyOf(region, pages);
      if (!copy) continue;
      const box = document.createElement("div");
      box.append(copy);
      Object.assign(box.style, { left: points(marginLeft / 2), right: points(marginRight / 2) });
      if (region === "header") box.style.top = points(page.headerDistance - EDGE);
      else box.style.bottom = points(page.footerDistance - 2 * EDGE);
      sheet.append(box);
    }
    host.append(sheet);
  }
  document.body.append(host);
  document.documentElement.dataset.printing = "headers";
  // Page numbers have different widths, which moves tabs aligned to the right.
  layOutTabs(host.querySelectorAll<HTMLElement>(".doc-content p"), 1, (span, look) => {
    for (const [name, value] of Object.entries(tabCss(look))) span.style.setProperty(name, value);
  });
  await settled();
  return {
    page: {
      ...page, marginLeft, marginRight, gutter: 0, marginTop: EDGE, marginBottom: EDGE,
    },
    remove: () => {
      host.remove();
      delete document.documentElement.dataset.printing;
    },
  };
}

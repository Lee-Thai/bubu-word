import type { PageSetup, Pages, Region } from "../../../ipc/types";
import { formatNumber, pageNumber, pagesOf } from "../../../shared/document/page";

/** Custom properties for the page fields inside an element. The page index starts at 0. */
export function numberStyle(index: number, count: number, page: PageSetup): Record<string, string> {
  return {
    "--page-number": `"${formatNumber(pageNumber(index, page), page.numberFormat)}"`,
    "--page-count": `"${count}"`,
  };
}

/**
 * The page to take the number from where one header stands for many. The screen shows the
 * header of the first page and the footer of the last one.
 */
export function pageWith(
  region: Region,
  pages: Pages,
  count: number,
  page: PageSetup,
  evenAndOdd: boolean,
): number {
  const fits = (index: number) => pagesOf(index, page, evenAndOdd) === pages;
  if (region === "footer") {
    for (let i = count - 1; i >= 0; i--) if (fits(i)) return i;
  }
  for (let i = 0; i < 3; i++) if (fits(i)) return i;
  return 0;
}

/**
 * Estimated number of pages: how often the height of a page fits into the text, counted
 * again after every page break.
 */
export function estimatePages(height: number, breaks: number[], pageHeight: number): number {
  let pages = 0;
  let start = 0;
  for (const end of [...breaks, height]) {
    // Less than a line too much is only rounding.
    pages += Math.max(1, Math.ceil((end - start) / pageHeight - 0.01));
    start = end;
  }
  return pages;
}

/** Index of the page that something with its lower edge at `bottom` is on. */
export const pageAt = (bottom: number, breaks: number[], pageHeight: number): number =>
  estimatePages(bottom, breaks.filter((end) => end < bottom), pageHeight) - 1;

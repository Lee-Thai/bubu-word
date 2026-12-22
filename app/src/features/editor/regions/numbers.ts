import type { PageSetup } from "../../../ipc/types";
import { formatNumber, pageNumber } from "../../../shared/document/page";

/** Custom properties for the page fields inside an element. The page index starts at 0. */
export function numberStyle(index: number, count: number, page: PageSetup): Record<string, string> {
  return {
    "--page-number": `"${formatNumber(pageNumber(index, page), page.numberFormat)}"`,
    "--page-count": `"${count}"`,
  };
}

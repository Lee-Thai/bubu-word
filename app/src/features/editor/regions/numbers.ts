import type { PageSetup } from "../../../ipc/types";
import { formatNumber } from "../../../shared/document/page";

/** Custom properties for the page fields on a page with this number. */
export function numberStyle(number: number, count: number, page: PageSetup): Record<string, string> {
  return {
    "--page-number": `"${formatNumber(number, page.numberFormat)}"`,
    "--page-count": `"${count}"`,
  };
}

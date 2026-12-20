import { describe, expect, it } from "vitest";
import type { DocxBlock, HeaderFooter, PageSetup } from "../../ipc/types";
import {
  fieldKind, findHeader, findPageNumbers, headerLine, hidesFirstNumber, NUMBER_STYLES,
  type PageNumbers, pageNumberInlines, removePageNumbers, withPageNumbers,
} from "./headers";
import { MARGINS } from "./page";

const page: PageSetup = {
  width: 11906, height: 16838, ...MARGINS.normal,
  gutter: 0, headerDistance: 708, footerDistance: 708, titlePage: false, numberFormat: "decimal",
};
const name = headerLine([{ type: "text", text: "Công ty Gấu Trúc", props: {} }]);
const numbers: PageNumbers = { region: "footer", align: "center", style: "plain" };
const header = (blocks: DocxBlock[], pages: HeaderFooter["pages"] = "default"): HeaderFooter => ({
  region: "header", pages, blocks,
});
const set = (headers: HeaderFooter[], change: Partial<PageNumbers> = {}, hide = false, p = page) =>
  withPageNumbers({ page: p, headers }, { ...numbers, ...change }, hide, "Trang");

describe("page numbers", () => {
  it("finds again what it has written", () => {
    for (const region of ["header", "footer"] as const) {
      for (const align of ["left", "center", "right"] as const) {
        for (const style of NUMBER_STYLES) {
          const { headers } = set([], { region, align, style });
          expect(findPageNumbers(headers)).toEqual({ region, align, style });
        }
      }
    }
  });

  it("moves them and leaves everything else", () => {
    const first = set([header([name])], { region: "header", align: "right" });
    expect(findHeader(first.headers, "header", "default")!.blocks).toHaveLength(2);
    const moved = set(first.headers, { style: "wordTotal" });
    expect(findHeader(moved.headers, "header", "default")!.blocks).toEqual([name]);
    expect(set(moved.headers, { style: "wordTotal" })).toEqual(moved);
  });

  it("keeps the words around a number when it goes away", () => {
    const line = headerLine([
      { type: "text", text: "Hợp đồng số 12, trang ", props: {} },
      ...pageNumberInlines("plain", "Trang"),
    ]);
    expect(removePageNumbers([header([line])])[0].blocks).toEqual([
      { ...line, content: line.content.slice(0, 1) },
    ]);
    const only = headerLine(pageNumberInlines("wordTotal", "Trang"));
    expect(removePageNumbers([header([only])])[0].blocks).toEqual([headerLine()]);
  });

  it("hides only the number on the first page", () => {
    const hidden = set([header([name])], { region: "header" }, true);
    expect(hidden.page.titlePage).toBe(true);
    expect(hidesFirstNumber(hidden, "header")).toBe(true);
    expect(findHeader(hidden.headers, "header", "first")!.blocks).toEqual([name]);

    const shown = set(hidden.headers, { region: "header" }, false, hidden.page);
    expect(shown.page.titlePage).toBe(false);
    expect(hidesFirstNumber(shown, "header")).toBe(false);
  });

  it("does not throw away a first page that differs", () => {
    const own = headerLine([{ type: "text", text: "Bìa", props: {} }]);
    const title = { ...page, titlePage: true };
    const all = [header([name]), header([own], "first")];
    const shown = set(all, { region: "header" }, false, title);
    expect(shown.page.titlePage).toBe(true);
    expect(findHeader(shown.headers, "header", "first")!.blocks).toHaveLength(2);
    const hidden = set(shown.headers, { region: "header" }, true, shown.page);
    expect(findHeader(hidden.headers, "header", "first")!.blocks).toEqual([own]);
  });
});

it("knows page fields from others", () => {
  expect(fieldKind(" PAGE \\* MERGEFORMAT")).toBe("page");
  expect(fieldKind("NUMPAGES")).toBe("pages");
  expect(fieldKind("PAGEREF x")).toBeNull();
  expect(fieldKind('INCLUDETEXT "/etc/hosts"')).toBeNull();
});

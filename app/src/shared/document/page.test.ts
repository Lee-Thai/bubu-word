import { describe, expect, it } from "vitest";
import type { PageSetup } from "../../ipc/types";
import { effectivePage, firstPageExtra } from "../state/pageRoom";
import {
  formatNumber, MARGINS, maxMargin, MIN_TEXT, pagesOf, paperOf, textWidth, withOrientation, withPaper,
} from "./page";

const a4: PageSetup = {
  width: 11906, height: 16838, ...MARGINS.office,
  gutter: 0, headerDistance: 708, footerDistance: 708, titlePage: false, numberFormat: "decimal",
};

describe("paper", () => {
  it("turns the margins with the paper and back", () => {
    const page = { ...a4, marginTop: 2, marginRight: 1, marginBottom: 3, marginLeft: 4 };
    const turned = withOrientation(page, true);
    expect(turned).toMatchObject({
      width: 16838, height: 11906,
      marginTop: 1, marginRight: 3, marginBottom: 4, marginLeft: 2,
    });
    expect(withOrientation(turned, false)).toEqual(page);
    expect(withOrientation(turned, true)).toBe(turned);
  });

  it("keeps the orientation when the size changes", () => {
    const letter = withPaper(withOrientation(a4, true), "letter");
    expect([letter.width, letter.height]).toEqual([15840, 12240]);
    expect(paperOf(letter)).toBe("letter");
    expect(paperOf({ ...a4, width: 11900, height: 16840 })).toBe("a4");
    expect(paperOf({ ...a4, width: 8391 })).toBeNull();
  });

  it("always leaves room for text", () => {
    const wide = { ...a4, marginTop: 8000, marginBottom: 8000 };
    const turned = withOrientation(wide, true);
    expect(textWidth(turned)).toBeGreaterThanOrEqual(MIN_TEXT);
    expect(maxMargin(a4, "marginLeft")).toBe(a4.width - a4.marginRight - MIN_TEXT);
  });

  it("moves only the text of the first page for its own header", () => {
    expect(firstPageExtra(a4, 300, 3000, 0)).toBe(708 + 3000 - a4.marginTop);
    expect(firstPageExtra(a4, 3000, 300, 0)).toBe(0);
  });

  it("makes room for a header that is taller than the margin", () => {
    expect(effectivePage(a4, 300, 300)).toEqual(a4);
    expect(effectivePage({ ...a4, gutter: 500 }, 2000, 0)).toMatchObject({
      marginTop: 2708, marginBottom: a4.marginBottom, marginLeft: a4.marginLeft + 500, gutter: 0,
    });
    const crowded = effectivePage(a4, 90000, 90000);
    expect(crowded.height - crowded.marginTop - crowded.marginBottom).toBeGreaterThanOrEqual(MIN_TEXT);
  });
});

describe("page numbers", () => {
  it("writes them like Word", () => {
    expect([1, 4, 9, 14, 1990].map((n) => formatNumber(n, "lowerRoman"))).toEqual(
      ["i", "iv", "ix", "xiv", "mcmxc"],
    );
    expect([1, 26, 27, 53].map((n) => formatNumber(n, "upperLetter"))).toEqual(["A", "Z", "AA", "AAA"]);
    expect(formatNumber(0, "upperRoman")).toBe("0");
  });

  it("picks the header of a page", () => {
    const title = { ...a4, titlePage: true };
    expect([0, 1, 2].map((i) => pagesOf(i, title, false))).toEqual(["first", "default", "default"]);
    expect([0, 1, 2].map((i) => pagesOf(i, a4, true))).toEqual(["default", "even", "default"]);
    // Odd and even go by the number on the page.
    expect(pagesOf(0, { ...a4, numberStart: 2 }, true)).toBe("even");
  });
});

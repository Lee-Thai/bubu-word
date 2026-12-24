import { describe, expect, it } from "vitest";
import type { PageSetup, Section } from "../../ipc/types";
import { pageAt, pageBoxes, sectionLayouts } from "./pageBoxes";

const page: PageSetup = {
  width: 12000, height: 15000,
  marginTop: 1500, marginRight: 1500, marginBottom: 3000, marginLeft: 1500,
  gutter: 0, headerDistance: 700, footerDistance: 700, titlePage: false, numberFormat: "decimal",
};
const turned: PageSetup = { ...page, width: 15000, height: 12000 };
const sections = (...pages: PageSetup[]): Section[] => pages.map((p) => ({ page: p, headers: [] }));

/** Pages given by their sections, such as `[0, 0, 1]`. */
const boxesOf = (all: Section[], of: number[], evenAndOdd = false) =>
  pageBoxes(
    sectionLayouts(all),
    of.map((section, i) => ({ section, first: of[i - 1] !== section })),
    evenAndOdd,
  );

describe("places on the screen", () => {
  it("puts pages below each other, with less room on the first one", () => {
    const layouts = sectionLayouts(sections({ ...page, titlePage: true }), [
      { header: 0, firstHeader: 950, footer: 0 },
    ]);
    const boxes = pageBoxes(layouts, [{ section: 0, first: true }, { section: 0, first: false }], false);
    expect(boxes).toMatchObject([
      { top: 0, bottom: 1000, textTop: 110, textBottom: 800, left: 0, right: 800, textLeft: 100, textRight: 700 },
      { top: 1024, bottom: 2024, textTop: 1124, textBottom: 1824 },
    ]);
  });

  it("puts narrow pages in the middle of the widest one", () => {
    expect(boxesOf(sections(page, turned, page), [0, 1, 2])).toMatchObject([
      { left: 100, right: 900, textLeft: 200, textRight: 800, top: 0, bottom: 1000 },
      { left: 0, right: 1000, textLeft: 100, textRight: 900, top: 1024, bottom: 1824 },
      { left: 100, right: 900, top: 1848, bottom: 2848 },
    ]);
  });

  it("finds the page at a height", () => {
    const boxes = boxesOf(sections(page), [0, 0, 0]);
    expect([-5, 0, 999, 1010, 1024, 2100, 9999].map((y) => pageAt(boxes, y))).toEqual([0, 0, 0, 0, 1, 2, 2]);
    expect(pageAt(boxes.slice(0, 1), 5000)).toBe(0);
  });

  it("survives pages of a section that has just gone", () => {
    expect(boxesOf(sections(page), [0, 1]).map((b) => b.section)).toEqual([0, 0]);
  });
});

describe("numbers and headers", () => {
  const numbers = (all: Section[], of: number[]) => boxesOf(all, of).map((b) => b.number);

  it("goes on in the next section, unless it starts anew", () => {
    expect(numbers(sections(page, page), [0, 0, 1, 1])).toEqual([1, 2, 3, 4]);
    expect(numbers(sections(page, { ...page, numberStart: 1 }), [0, 0, 1, 1])).toEqual([1, 2, 1, 2]);
    expect(numbers(sections({ ...page, numberStart: 0 }, page), [0, 1])).toEqual([0, 1]);
  });

  it("leaves a number out for a section that starts on an odd or even page", () => {
    expect(numbers(sections(page, { ...page, start: "oddPage" }), [0, 1, 1])).toEqual([1, 3, 4]);
    expect(numbers(sections(page, { ...page, start: "evenPage" }), [0, 1])).toEqual([1, 2]);
    expect(numbers(sections({ ...page, start: "evenPage" }), [0])).toEqual([1]);
  });

  it("picks the header of a page", () => {
    const title = { ...page, titlePage: true };
    const kinds = (all: Section[], of: number[], evenAndOdd: boolean) =>
      boxesOf(all, of, evenAndOdd).map((b) => b.pages);
    expect(kinds(sections(title), [0, 0, 0], false)).toEqual(["first", "default", "default"]);
    expect(kinds(sections(page), [0, 0, 0], true)).toEqual(["default", "even", "default"]);
    // Odd and even go by the number on the page.
    expect(kinds(sections({ ...page, numberStart: 2 }), [0], true)).toEqual(["even"]);
    expect(kinds(sections(page, title), [0, 1, 1], false)).toEqual(["default", "first", "default"]);
  });
});

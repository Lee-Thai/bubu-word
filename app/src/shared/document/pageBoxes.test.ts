import { expect, it } from "vitest";
import type { PageSetup } from "../../ipc/types";
import { pageAt, pageBoxes } from "./pageBoxes";

const page: PageSetup = {
  width: 12000, height: 15000,
  marginTop: 1500, marginRight: 1500, marginBottom: 3000, marginLeft: 1500,
  gutter: 0, headerDistance: 700, footerDistance: 700, titlePage: false, numberFormat: "decimal",
};

it("places pages below each other, with less room on the first one", () => {
  expect(pageBoxes(page, 150, 2)).toEqual([
    { top: 0, bottom: 1000, textTop: 110, textBottom: 800 },
    { top: 1024, bottom: 2024, textTop: 1124, textBottom: 1824 },
  ]);
});

it("finds the page at a height", () => {
  const boxes = pageBoxes(page, 0, 3);
  expect([-5, 0, 999, 1010, 1024, 2100, 9999].map((y) => pageAt(boxes, y))).toEqual([0, 0, 0, 0, 1, 2, 2]);
  expect(pageAt(pageBoxes(page, 0, 1), 5000)).toBe(0);
});

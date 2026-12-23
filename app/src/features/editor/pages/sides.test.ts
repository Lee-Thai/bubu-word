// @vitest-environment jsdom
import { expect, it } from "vitest";
import type { DocxBlock, PageSetup } from "../../../ipc/types";
import { openInEditor, testDocument, textBlock } from "../testing";

const base = testDocument([]).page;
const breakOf = (page: Partial<PageSetup>): DocxBlock => ({
  type: "opaque", kind: "section", xml: "", preview: [],
  section: { page: { ...base, ...page }, headers: [] },
});

it("leaves room beside the text of narrow pages", () => {
  const table: DocxBlock = {
    type: "table", props: { indent: 150 }, grid: [1500],
    rows: [{ cells: [{ props: { colSpan: 1, rowSpan: 1 }, blocks: [textBlock("t")] }] }],
  };
  const turned = { width: 16838, height: 11906 };
  const { editor } = openInEditor(
    testDocument([textBlock("a"), breakOf({}), textBlock("b"), breakOf(turned), textBlock("c"), table, textBlock("")]),
  );
  const sides = [...editor.view.dom.children].map((el) =>
    (el as HTMLElement).style.getPropertyValue("--side-left"),
  );
  const room = `${Math.round(((16838 - 11906) / 30) * 1000) / 1000}px`;
  expect(sides).toEqual([room, room, "", "", room, "", room]);
  const found = editor.view.dom.querySelector("table")!;
  expect(found.classList).toContain("page-side");
  expect(parseFloat(found.style.marginLeft)).toBeCloseTo(parseFloat(room) + 10, 2);
});

it("changes nothing in documents with one kind of page", () => {
  const { editor } = openInEditor(testDocument([textBlock("a")]));
  expect(editor.view.dom.querySelector(".page-side")).toBeNull();
});

it("counts the space of the paragraph before a break", () => {
  const spaced = (text: string, props: object): DocxBlock => ({ ...textBlock(text), props }) as DocxBlock;
  const { editor } = openInEditor(
    testDocument([spaced("a", { spaceAfter: 120 }), breakOf({}), spaced("b", { spaceBefore: 480 })]),
  );
  const last = editor.view.dom.lastElementChild as HTMLElement;
  expect(last.style.getPropertyValue("--before")).toBe("24px");
});

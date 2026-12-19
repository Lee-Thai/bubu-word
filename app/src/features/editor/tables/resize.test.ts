// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DocxTable } from "../../../ipc/types";
import { openInEditor, testDocument, textBlock } from "../testing";

// jsdom has no layout. Cells are 100 by 20 pixels, and 1 pixel is 15 twips.
const WIDTH = 100;
const HEIGHT = 20;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const row = this.closest("tr");
    const y = row ? row.rowIndex * HEIGHT : 0;
    if (this instanceof HTMLTableCellElement) {
      return new DOMRect(this.cellIndex * WIDTH, y, this.colSpan * WIDTH, this.rowSpan * HEIGHT);
    }
    return new DOMRect(0, y, 2 * WIDTH, row ? HEIGHT : 2 * HEIGHT);
  });
});

afterEach(() => vi.restoreAllMocks());

function start(firstHeight?: { value: number; exact: boolean }) {
  const cell = (text: string) => ({
    props: { colSpan: 1, rowSpan: 1 },
    blocks: [textBlock(text)],
  });
  const table: DocxTable = {
    type: "table",
    props: {},
    grid: [1500, 1500],
    rows: [
      { height: firstHeight, cells: [cell("a"), cell("b")] },
      { cells: [cell("c"), cell("d")] },
    ],
  };
  const { editor, blocks } = openInEditor(testDocument([table, textBlock("")]));
  const td = (index: number) => editor.view.dom.querySelectorAll("td")[index];
  const press = (index: number, clientX: number, clientY: number) => {
    const event = { target: td(index), button: 0, clientX, clientY, preventDefault() {} };
    return editor.view.someProp("handleDOMEvents", (on) =>
      on.mousedown?.(editor.view, event as unknown as MouseEvent) || undefined,
    );
  };
  const release = (clientX: number, clientY: number) =>
    window.dispatchEvent(new MouseEvent("mouseup", { clientX, clientY }));
  const heights = () => (blocks()[0] as DocxTable).rows.map((row) => row.height);
  const grid = () => (blocks()[0] as DocxTable).grid;
  return { editor, press, release, heights, grid };
}

it("drags the bottom of a row", () => {
  const { editor, press, release, heights, grid } = start();
  expect(press(0, 50, 19)).toBe(true);
  expect(document.querySelector(".table-resize-guide.row")).not.toBeNull();
  release(50, 49);
  expect(document.querySelector(".table-resize-guide")).toBeNull();
  // 20 pixels and 30 more.
  expect(heights()).toEqual([{ value: 750, exact: false }, undefined]);
  expect(grid()).toEqual([1500, 1500]);
  editor.commands.undo();
  expect(heights()).toEqual([undefined, undefined]);
});

it("takes the row above when the pointer is just below the line", () => {
  const { press, release, heights } = start();
  press(2, 50, 21);
  release(50, 31);
  expect(heights()).toEqual([{ value: 450, exact: false }, undefined]);
});

it("keeps a least height, and lets go of an exact one", () => {
  const { press, release, heights } = start({ value: 300, exact: true });
  press(0, 50, 19);
  release(50, -500);
  expect(heights()[0]).toEqual({ value: 120, exact: false });
});

it("leaves the top of the table, the text, and a click without moving alone", () => {
  const { press, release, heights } = start();
  expect(press(0, 50, 1)).toBeUndefined();
  expect(press(0, 50, 10)).toBeUndefined();
  expect(press(0, 50, 19)).toBe(true);
  release(50, 19);
  expect(heights()).toEqual([undefined, undefined]);
});

it("stops on Escape", () => {
  const { press, release, heights } = start();
  press(0, 50, 19);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  release(50, 60);
  expect(heights()).toEqual([undefined, undefined]);
});

it("still drags columns, also at a corner", () => {
  const { press, release, heights, grid } = start();
  press(0, 99, 19);
  release(119, 40);
  expect(grid()).toEqual([1800, 1200]);
  expect(heights()).toEqual([undefined, undefined]);
});

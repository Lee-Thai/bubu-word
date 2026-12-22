// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { openInEditor, testDocument, textBlock } from "../testing";

function start(cut: boolean) {
  const { editor } = openInEditor(
    testDocument([
      {
        type: "table", props: {}, grid: [2000],
        rows: [{ cells: [{ props: { colSpan: 1, rowSpan: 1 }, blocks: [textBlock("a")] }] }],
      },
      textBlock(""),
    ]),
  );
  document.body.append(editor.view.dom);
  // Not in jsdom, and not needed here.
  editor.view.posAtCoords = () => null;
  const cell = editor.view.dom.querySelector("td")!;
  cell.classList.toggle("cell-cut", cut);
  cell.getBoundingClientRect = () => new DOMRect(0, 0, 100, 500);
  const seen = vi.fn();
  document.addEventListener("mousemove", seen);
  const fire = (type: string, on: Element, x: number, y: number) =>
    on.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
  const count = () => {
    const calls = seen.mock.calls.length;
    seen.mockClear();
    return calls;
  };
  return { cell, fire, count };
}

it("goes on selecting text between the pages", () => {
  const { cell, fire, count } = start(true);
  fire("mousedown", cell, 50, 100);
  fire("mousemove", document.body, 50, 250);
  expect(count()).toBe(0);
  // Outside of the cell, and in another one, it selects cells.
  fire("mousemove", document.body, 150, 250);
  fire("mousemove", cell, 50, 400);
  expect(count()).toBe(2);
  fire("mouseup", document.body, 50, 400);
  fire("mousemove", document.body, 50, 250);
  expect(count()).toBe(1);
});

it("leaves other cells alone", () => {
  const { cell, fire, count } = start(false);
  fire("mousedown", cell, 50, 100);
  fire("mousemove", document.body, 50, 250);
  expect(count()).toBe(1);
});

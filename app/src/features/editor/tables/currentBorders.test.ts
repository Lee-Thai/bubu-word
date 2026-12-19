// @vitest-environment jsdom
import type { Editor } from "@tiptap/react";
import { CellSelection } from "@tiptap/pm/tables";
import { expect, it } from "vitest";
import type { Border, DocxTable } from "../../../ipc/types";
import { tableFormat } from "../../../shared/document/tables";
import { openInEditor, testDocument, textBlock } from "../testing";

const PEN: Border = { style: "single", size: 12, color: "FF0000" };

function start(props: DocxTable["props"] = {}) {
  const cells = () =>
    [1, 2, 3].map(() => ({ props: { colSpan: 1, rowSpan: 1 }, blocks: [textBlock("x")] }));
  const rows = [1, 2, 3].map(() => ({ cells: cells() }));
  const table: DocxTable = { type: "table", props, grid: [1000, 1000, 1000], rows };
  const { editor } = openInEditor(testDocument([table, textBlock("")]));
  editor.commands.setTextSelection(4);
  return editor;
}

/** Selects from one cell to another, counted in reading order. */
function select(editor: Editor, from: number, to: number) {
  const at: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableCell") at.push(pos);
  });
  const { doc, tr } = editor.state;
  editor.view.dispatch(tr.setSelection(CellSelection.create(doc, at[from], at[to])));
}

const current = (editor: Editor) => tableFormat(editor.state)!.borders;

it("shows the borders of the table style, and none without one", () => {
  expect(current(start({ style: "LiBang" }))).toEqual({
    preset: "all",
    line: { size: 4, color: null },
  });
  expect(current(start())).toEqual({ preset: "none", line: null });
});

it.each(["all", "outer", "inner"] as const)("shows %s after drawing it", (preset) => {
  const editor = start();
  editor.commands.setTableBorders(preset, PEN);
  expect(current(editor)).toEqual({ preset, line: { size: 12, color: "FF0000" } });
  editor.commands.undo();
  expect(current(editor).preset).toBe("none");
});

it("follows the selected cells", () => {
  const editor = start();
  select(editor, 4, 4);
  editor.commands.setTableBorders("outer", PEN);
  // One cell has no lines inside.
  expect(current(editor).preset).toBe("all");
  select(editor, 4, 5);
  expect(current(editor).preset).toBeNull();
  // The line is shared, so the cell next to it has it too.
  select(editor, 0, 2);
  expect(current(editor)).toEqual({ preset: null, line: { size: 12, color: "FF0000" } });
  select(editor, 0, 0);
  expect(current(editor).preset).toBe("none");
  editor.commands.setTextSelection(4);
  expect(current(editor).preset).toBeNull();
});

it("gives no width or color when lines differ", () => {
  const editor = start({ style: "LiBang" });
  editor.commands.setTableBorders("outer", PEN);
  expect(current(editor)).toEqual({ preset: "all", line: null });
});

it("does not look for lines inside a merged cell", () => {
  const editor = start({ style: "LiBang" });
  select(editor, 0, 8);
  editor.commands.mergeTableCells();
  expect(current(editor).preset).toBe("all");
  editor.commands.setTableBorders("none", PEN);
  expect(current(editor).preset).toBe("none");
});

it("changes the width and color of the lines of the table", () => {
  const editor = start({ style: "LiBang" });
  editor.commands.restyleTableBorders({ size: 18 });
  editor.commands.restyleTableBorders({ color: "FF9900" });
  expect(current(editor)).toEqual({ preset: "all", line: { size: 18, color: "FF9900" } });
  editor.commands.restyleTableBorders({ color: null });
  expect(current(editor)).toEqual({ preset: "all", line: { size: 18, color: null } });
  editor.commands.undo();
  expect(current(editor).line).toEqual({ size: 4, color: null });
});

it("adds no lines, and reaches those set on single cells", () => {
  const editor = start();
  editor.commands.restyleTableBorders({ size: 18 });
  expect(current(editor).preset).toBe("none");
  select(editor, 0, 4);
  editor.commands.setTableBorders("outer", PEN);
  editor.commands.setTextSelection(4);
  editor.commands.restyleTableBorders({ size: 24 });
  expect(current(editor)).toEqual({ preset: null, line: { size: 24, color: "FF0000" } });
  select(editor, 0, 4);
  expect(current(editor).preset).toBe("outer");
});

it("changes only the lines of the selected cells", () => {
  const editor = start({ style: "LiBang" });
  select(editor, 0, 4);
  editor.commands.restyleTableBorders({ size: 24 });
  expect(current(editor)).toEqual({ preset: "all", line: { size: 24, color: null } });
  select(editor, 8, 8);
  expect(current(editor).line).toEqual({ size: 4, color: null });
  editor.commands.setTextSelection(4);
  expect(current(editor)).toEqual({ preset: "all", line: null });
});

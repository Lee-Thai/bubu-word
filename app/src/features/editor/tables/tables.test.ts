// @vitest-environment jsdom
import type { Editor } from "@tiptap/react";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { expect, it, describe } from "vitest";
import type { Border, DocxBlock, DocxTable } from "../../../ipc/types";
import { openInEditor, testDocument, textBlock } from "../testing";
import { moveBorder } from "./resize";
import { tableFormat } from "../../../shared/document/tables";
import { inlineText } from "../../../shared/document/text";

const PEN: Border = { style: "single", size: 8, color: "FF0000" };
const NIL: Border = { style: "nil", size: 0 };

const tableOf = (blocks: DocxBlock[]) => blocks.find((b) => b.type === "table") as DocxTable;

function textOf(block: DocxBlock): string {
  return block.type === "paragraph" ? block.content.map(inlineText).join("") : "";
}

/** Cell texts, row by row. */
const texts = (table: DocxTable) =>
  table.rows.map((row) => row.cells.map((cell) => cell.blocks.map(textOf).join("/")));

const spans = (table: DocxTable) =>
  table.rows.map((row) => row.cells.map(({ props }) => [props.colSpan, props.rowSpan]));

function makeTable(rows: string[][]): DocxTable {
  return {
    type: "table",
    props: {},
    grid: rows[0].map((_, i) => 1000 * (i + 1)),
    rows: rows.map((row) => ({
      cells: row.map((text) => ({
        props: { colSpan: 1, rowSpan: 1 },
        blocks: [textBlock(text)],
      })),
    })),
  };
}

const ABC = () => makeTable([["a", "b", "c"], ["d", "e", "f"], ["g", "h", "i"]]);

const open = (...blocks: DocxBlock[]) => openInEditor(testDocument(blocks));

/** Position of the cell holding a text. */
function cellPos(editor: Editor, text: string): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableCell" && node.textContent === text) found = pos;
  });
  if (found < 0) throw new Error(`no cell ${text}`);
  return found;
}

const put = (editor: Editor, text: string) =>
  editor.commands.setTextSelection(cellPos(editor, text) + 2);

function select(editor: Editor, from: string, to: string) {
  const { state, view } = editor;
  const selection = CellSelection.create(state.doc, cellPos(editor, from), cellPos(editor, to));
  view.dispatch(state.tr.setSelection(selection));
}

const press = (editor: Editor, key: string, shiftKey = false) =>
  editor.view.someProp("handleKeyDown", (f) =>
    f(editor.view, new KeyboardEvent("keydown", { key, shiftKey })),
  );

describe("inserting", () => {
  it("puts the table before an empty line and fills the text width", () => {
    const { editor, blocks } = open(textBlock(""));
    editor.commands.insertTable(2, 4);
    const [table, after] = blocks() as [DocxTable, DocxBlock];
    expect(table.grid.reduce((a, b) => a + b)).toBe(11906 - 2880);
    expect(texts(table)).toEqual([["", "", "", ""], ["", "", "", ""]]);
    expect(table.props.style).toBe("LiBang");
    expect(after.type).toBe("paragraph");
    editor.commands.insertContent("x");
    expect(texts(tableOf(blocks()))[0][0]).toBe("x");
  });

  it("splits the paragraph at the cursor", () => {
    const { editor, blocks } = open(textBlock("trước sau"));
    editor.commands.setTextSelection(7);
    editor.commands.insertTable(1, 1);
    expect(blocks().map((b) => (b.type === "table" ? "#" : textOf(b)))).toEqual([
      "trước ", "#", "sau",
    ]);
    editor.commands.undo();
    expect(blocks()).toEqual([textBlock("trước sau")]);
    editor.commands.redo();
    expect(blocks()).toHaveLength(3);
  });

  it("nests a table inside a cell", () => {
    const outer = ABC();
    outer.props.cellMargins = { left: 108, right: 108 };
    const { editor, blocks } = open(outer, textBlock(""));
    put(editor, "c");
    editor.commands.insertTable(1, 2);
    const inner = tableOf(tableOf(blocks()).rows[0].cells[2].blocks);
    expect(inner.grid).toEqual([1392, 1392]);
  });

  it("shows no space beside the text when no style sets any, as Word", () => {
    const { editor } = open(ABC(), textBlock(""));
    expect(editor.view.dom.querySelector("td")!.style.padding).toMatch(/^0(px)?( 0(px)?)*$/);
  });
});

it("keeps every property when loading and reading back", () => {
  const table = ABC();
  table.props = {
    style: "LiBang", align: "center", indent: 50, borders: { top: PEN },
    cellMargins: { left: 20 }, extra: ["<w:tblLook/>"],
  };
  table.rows[0].height = { value: 600, exact: false };
  Object.assign(table.rows[0], { header: true, cantSplit: true, extra: ["<w:hidden/>"] });
  table.rows[0].cells[0].props = {
    colSpan: 1, rowSpan: 3, shading: "FFFF00", vAlign: "center", borders: { left: NIL },
    margins: { top: 10 }, extra: ["<w:noWrap/>"],
  };
  table.rows[1].cells.shift();
  table.rows[2].cells.shift();
  const all = [table, textBlock("")];
  expect(open(...all).blocks()).toEqual(all);
});

describe("rows and columns", () => {
  it("adds rows that copy shape, look and paragraph formatting", () => {
    const table = ABC();
    Object.assign(table.rows[1], { header: true, cantSplit: true });
    table.rows[1].cells = [
      {
        props: { colSpan: 2, rowSpan: 1, shading: "EEEEEE" },
        blocks: [{ ...textBlock("d"), props: { align: "center" } } as DocxBlock],
      },
      table.rows[1].cells[2],
    ];
    const { editor, blocks } = open(table, textBlock(""));
    put(editor, "d");
    editor.commands.addTableRow("below");
    const result = tableOf(blocks());
    expect(texts(result)).toEqual([["a", "b", "c"], ["d", "f"], ["", ""], ["g", "h", "i"]]);
    const [added] = result.rows[2].cells;
    expect(added.props).toEqual({ colSpan: 2, rowSpan: 1, shading: "EEEEEE" });
    expect(added.blocks[0]).toMatchObject({ props: { align: "center" } });
    expect(result.rows[2]).toMatchObject({ cantSplit: true });
    expect(result.rows[2].header).toBeUndefined();
  });

  it("lets a merged cell grow over a new row", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    select(editor, "a", "d");
    editor.commands.mergeTableCells();
    put(editor, "b");
    editor.commands.addTableRow("below");
    expect(spans(tableOf(blocks()))[0][0]).toEqual([1, 3]);
    expect(tableOf(blocks()).rows.map((r) => r.cells.length)).toEqual([3, 2, 2, 3]);
  });

  it("adds as many rows as are selected", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    select(editor, "a", "d");
    editor.commands.addTableRow("above");
    expect(texts(tableOf(blocks())).map((r) => r[0])).toEqual(["", "", "a", "d", "g"]);
  });

  it("adds a column next to the cursor with the same width", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    put(editor, "e");
    editor.commands.addTableColumn("left");
    expect(tableOf(blocks()).grid).toEqual([1000, 2000, 2000, 3000]);
    expect(texts(tableOf(blocks()))[1]).toEqual(["d", "", "e", "f"]);
    editor.commands.undo();
    expect(blocks()[0]).toEqual(ABC());
  });

  it("does not grow beyond the text area", () => {
    const { editor, blocks } = open(textBlock(""));
    editor.commands.insertTable(1, 2);
    for (let i = 0; i < 4; i++) editor.commands.addTableColumn("right");
    const { grid } = tableOf(blocks());
    expect(grid).toHaveLength(6);
    expect(grid.reduce((a, b) => a + b)).toBeLessThanOrEqual(9026 + 6);
  });

  it("deletes rows, columns and, with the last of them, the table", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    put(editor, "b");
    editor.commands.deleteTableColumn();
    expect(tableOf(blocks()).grid).toEqual([1000, 3000]);
    put(editor, "d");
    editor.commands.deleteTableRow();
    expect(texts(tableOf(blocks()))).toEqual([["a", "c"], ["g", "i"]]);
    select(editor, "a", "g");
    editor.commands.deleteTableRow();
    expect(blocks()).toEqual([textBlock("")]);
  });
});

describe("cells", () => {
  it("merges and splits", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    select(editor, "a", "e");
    editor.commands.mergeTableCells();
    const merged = tableOf(blocks());
    expect(texts(merged)).toEqual([["a/b/d/e", "c"], ["f"], ["g", "h", "i"]]);
    expect(spans(merged)[0][0]).toEqual([2, 2]);
    editor.commands.splitTableCell();
    expect(tableOf(blocks()).rows.map((r) => r.cells.length)).toEqual([3, 3, 3]);
  });

  it("formats all selected cells, and only those", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    select(editor, "b", "e");
    editor.commands.setParagraphProps({ align: "center" });
    editor.commands.toggleCharacter("bold");
    editor.commands.setCellShading("DBEAFE");
    editor.commands.setCellAlign("center");
    const rows = tableOf(blocks()).rows;
    const look = rows.map((row) =>
      row.cells.map(({ props, blocks: [p] }) =>
        p.type === "paragraph" && p.content[0].type === "text"
          ? [p.props.align, p.content[0].props.bold, props.shading, props.vAlign].join()
          : "",
      ),
    );
    const on = "center,true,DBEAFE,center";
    expect(look).toEqual([[",,,", on, ",,,"], [",,,", on, ",,,"], [",,,", ",,,", ",,,"]]);
  });

  it("makes lists inside cells", () => {
    const { editor } = open(ABC(), textBlock(""));
    select(editor, "a", "d");
    editor.commands.toggleDocList("decimal");
    const markers = [...editor.view.dom.querySelectorAll("[data-marker]")];
    expect(markers.map((el) => el.getAttribute("data-marker"))).toEqual(["1.", "2."]);
  });

  it("keeps the whole table when columns are evened out", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    put(editor, "a");
    editor.commands.evenTableColumns();
    expect(tableOf(blocks()).grid).toEqual([2000, 2000, 2000]);
  });
});

describe("borders", () => {
  it("change on the table when only the cursor is in it", () => {
    const table = ABC();
    table.rows[0].cells[0].props.borders = { top: PEN, left: PEN };
    const { editor, blocks } = open(table, textBlock(""));
    put(editor, "e");
    editor.commands.setTableBorders("none", PEN);
    const result = tableOf(blocks());
    expect(result.rows[0].cells[0].props.borders).toBeUndefined();
    expect(result.props.borders).toEqual({
      top: NIL, left: NIL, bottom: NIL, right: NIL, insideH: NIL, insideV: NIL,
    });
    editor.commands.setTableBorders("outer", PEN);
    expect(tableOf(blocks()).props.borders).toEqual({
      top: PEN, left: PEN, bottom: PEN, right: PEN, insideH: NIL, insideV: NIL,
    });
  });

  it("change on both sides of the edge of selected cells", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    select(editor, "b", "e");
    editor.commands.setTableBorders("outer", PEN);
    const borders = tableOf(blocks()).rows.map((r) => r.cells.map((c) => c.props.borders));
    expect(borders).toEqual([
      [{ right: PEN }, { top: PEN, left: PEN, right: PEN }, { left: PEN }],
      [{ right: PEN }, { bottom: PEN, left: PEN, right: PEN }, { left: PEN }],
      [undefined, { top: PEN }, undefined],
    ]);
  });

  it("are drawn by place in the table", () => {
    const table = ABC();
    table.props.borders = { top: PEN, insideV: { style: "double", size: 4 } };
    const { editor } = open(table, textBlock(""));
    const cells = [...editor.view.dom.querySelectorAll("td")];
    expect(cells[0].style.borderTop).toContain("1pt solid");
    expect(cells[0].style.borderRight).toContain("1.5pt double");
    expect(cells[3].getAttribute("style")).toContain("border-top: var(--table-gridline)");
  });
});

describe("keys", () => {
  it("move between cells with Tab, which adds a row at the end", () => {
    const { editor, blocks } = open(makeTable([["a", "b"]]), textBlock("sau"));
    put(editor, "a");
    press(editor, "Tab");
    editor.commands.insertContent("x");
    expect(texts(tableOf(blocks()))).toEqual([["a", "x"]]);
    press(editor, "Tab", true);
    press(editor, "Tab");
    press(editor, "Tab");
    editor.commands.insertContent("y");
    expect(texts(tableOf(blocks()))).toEqual([["a", "x"], ["y", ""]]);
  });

  it("make room above a table at the start", () => {
    const { editor, blocks } = open(makeTable([["a"]]), textBlock(""));
    put(editor, "a");
    press(editor, "Enter");
    expect(blocks().map((b) => b.type)).toEqual(["paragraph", "table", "paragraph"]);
  });

  it("empty selected cells with Delete and remove the table with Backspace", () => {
    const { editor, blocks } = open(makeTable([["a", "b"]]), textBlock("sau"));
    select(editor, "a", "b");
    press(editor, "Delete");
    expect(texts(tableOf(blocks()))).toEqual([["", ""]]);
    editor.commands.undo();
    select(editor, "a", "b");
    press(editor, "Backspace");
    expect(blocks()).toEqual([textBlock("sau")]);
  });
});

it("keeps a line after the last table", () => {
  const { editor, blocks } = open(makeTable([["a"]]), textBlock("x"));
  editor.view.dispatch(editor.state.tr.delete(editor.state.doc.firstChild!.nodeSize, editor.state.doc.content.size));
  expect(blocks().map((b) => b.type)).toEqual(["table", "paragraph"]);
});

it("moves a border without changing the total width", () => {
  expect(moveBorder([1000, 2000, 3000], 1, 500)).toEqual([1500, 1500, 3000]);
  expect(moveBorder([1000, 2000, 3000], 1, 9999)).toEqual([2700, 300, 3000]);
  expect(moveBorder([1000, 2000, 3000], 2, -9999)).toEqual([1000, 300, 4700]);
  expect(moveBorder([1000, 2000, 3000], 3, 500)).toEqual([1000, 2000, 3500]);
});

/** Any order of commands has to leave a table that Word can open. */
it("survives random edits", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 60; round++) {
    const { editor, blocks } = open(ABC(), textBlock(""));
    for (let step = 0; step < 25; step++) {
      const cells: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "tableCell") cells.push(pos);
      });
      if (cells.length === 0) break;
      const [a, b] = [cells[random(cells.length)], cells[random(cells.length)]];
      if (random(2)) editor.commands.setTextSelection(a + 2);
      else {
        const { state, view } = editor;
        view.dispatch(state.tr.setSelection(CellSelection.create(state.doc, a, b)));
      }
      [
        () => editor.commands.addTableRow(random(2) ? "above" : "below"),
        () => editor.commands.addTableColumn(random(2) ? "left" : "right"),
        () => editor.commands.deleteTableRow(),
        () => editor.commands.deleteTableColumn(),
        () => editor.commands.mergeTableCells(),
        () => editor.commands.mergeTableCells(),
        () => editor.commands.splitTableCell(),
        () => editor.commands.setTableBorders((["all", "outer", "inner", "none"] as const)[random(4)], PEN),
        () => editor.commands.undo(),
        () => editor.commands.redo(),
      ][random(10)]();

      editor.state.doc.check();
      const table = editor.state.doc.firstChild!;
      if (table.type.name !== "table") break;
      const map = TableMap.get(table);
      expect(map.problems).toBeNull();
      expect(table.attrs.grid).toHaveLength(map.width);
      expect(Math.min(...table.attrs.grid)).toBeGreaterThan(0);
      expect(tableOf(blocks()).rows).toHaveLength(map.height);
    }
    editor.destroy();
  }
});

describe("rows and pages", () => {
  const flags = (blocks: DocxBlock[]) => tableOf(blocks).rows.map((r) => [!!r.header, !!r.cantSplit]);
  const format = (editor: Editor) => tableFormat(editor.state)!;

  it("repeats all rows from the first one on", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    put(editor, "d");
    expect(format(editor)).toMatchObject({ header: false, canRepeat: false });
    expect(editor.commands.toggleHeaderRows()).toBe(false);
    select(editor, "a", "e");
    expect(editor.commands.toggleHeaderRows()).toBe(true);
    expect(flags(blocks()).map(([header]) => header)).toEqual([true, true, false]);
    editor.commands.undo();
    expect(format(editor).header).toBe(false);
    editor.commands.redo();
    expect(flags(blocks()).map(([header]) => header)).toEqual([true, true, false]);
    // Also from below the first row, and for all of them.
    put(editor, "d");
    expect(format(editor)).toMatchObject({ header: true, canRepeat: true });
    editor.commands.toggleHeaderRows();
    expect(flags(blocks()).map(([header]) => header)).toEqual([false, false, false]);
  });

  it("keeps the selected rows on one page", () => {
    const { editor, blocks } = open(ABC(), textBlock(""));
    select(editor, "d", "h");
    expect(format(editor).rowsSplit).toBe(true);
    editor.commands.toggleRowSplit();
    expect(format(editor).rowsSplit).toBe(false);
    expect(flags(blocks()).map(([, whole]) => whole)).toEqual([false, true, true]);
    editor.commands.toggleRowSplit();
    expect(tableOf(blocks()).rows[1]).not.toHaveProperty("cantSplit");
  });
});

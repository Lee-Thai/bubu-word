// @vitest-environment jsdom
import { expect, it } from "vitest";
import type { FlowBlock, FlowCut, FlowPage, FlowTable } from "../../../ipc/layout";
import type { DocxBlock, DocxTable } from "../../../ipc/types";
import type { PageBox } from "../../../shared/document/pageBoxes";
import { openInEditor, testDocument, textBlock } from "../testing";
import { cellsAcross } from "./cellBreaks";
import { breaksOf } from "./breaks";
import type { Source } from "./flow";
import { showBreaks } from "./plugin";
import { copyPart } from "./tableParts";

const boxes: PageBox[] = [0, 1000].map((top) => ({
  top, bottom: top + 900, textTop: top + 100, textBottom: top + 800,
  left: 0, right: 794, textLeft: 96, textRight: 698, section: 0, number: 1, pages: "default",
}));

const lines = (count: number): FlowBlock => ({
  type: "paragraph", before: 5, after: 7, parts: [new Array(count).fill(10)],
  keepNext: false, keepLines: false, pageBreakBefore: false, widowControl: true,
});

/** Texts of cells by row, and the lines that each paragraph is measured with. */
function start(rows: string[][][], count: number, spans: Record<string, number> = {}, vAlign?: "center") {
  const table: DocxTable = {
    type: "table", props: {}, grid: rows[0].map(() => 2000),
    rows: rows.map((row) => ({
      header: row[0][0] === "đầu" || undefined,
      cells: row.map((texts) => ({
        props: { colSpan: 1, rowSpan: spans[texts[0]] ?? 1, vAlign },
        blocks: texts.map(textBlock) as DocxBlock[],
      })),
    })),
  };
  const { editor } = openInEditor(testDocument([table, textBlock("")]));
  const node = editor.state.doc.child(0);
  const block: FlowTable = {
    type: "table", edge: 1, below: 1,
    rows: table.rows.map((row) => ({
      height: 0, minHeight: 0, header: row.header ?? false, cantSplit: false, keepNext: false,
      cells: row.cells.map(({ props, blocks }) => ({
        span: props.rowSpan, top: 2, bottom: 2, blocks: blocks.map(() => lines(count)),
      })),
    })),
  };
  const dom = editor.view.nodeDOM(0) as HTMLElement;
  const source: Source = { pos: 0, node, dom, roomTop: 0, stiff: false };
  return { editor, block, source, flow: { blocks: [block], sources: [source] } };
}

const cut = (row: number, cell: number, block: number, line: number): FlowCut => ({
  row, cell, at: { block, line }, end: 640, top: 2, originPage: 0, origin: 603,
});
const page = (line: number, rest: Partial<FlowPage> = {}): FlowPage => ({
  start: { block: 0, line }, section: 0, first: false, used: 700, header: 0, above: 0, divided: false, cuts: [], ...rest,
});

const textsOf = (table: HTMLElement) =>
  [...table.querySelectorAll("tr")].map((row) => [...row.cells].map((cell) => cell.textContent));

it("moves the lines and paragraphs of cells to the next page", () => {
  const { editor, flow } = start([[["dài"], ["một", "hai"]]], 9);
  const second = page(0, { divided: true, cuts: [cut(0, 0, 0, 4), cut(0, 1, 1, 0)] });
  const breaks = breaksOf(flow, [page(0), second], boxes);
  expect(breaks.gaps).toEqual([]);
  expect(breaks.holes).toEqual([]);
  // From 640 on the first page to 2 on the second one, in the cell that starts at 603.
  expect(breaks.cells.map((c) => c.holes)).toEqual([[[40, 399]], []]);
  expect(breaks.moved.map((m) => [m.node.textContent, m.margin])).toEqual([["hai", 362]]);

  expect(showBreaks(editor.view, breaks)).toBe(true);
  expect(showBreaks(editor.view, breaks)).toBe(false);
  const { dom } = editor.view;
  expect(dom.querySelectorAll("td.cell-cut")).toHaveLength(2);
  expect(dom.querySelectorAll("td > .page-holes > .page-hole")).toHaveLength(1);
  // It is only there to see.
  expect(editor.state.doc.textContent).toBe("dàimộthai");
});

it("keeps text of the first part in its middle", () => {
  const { flow } = start([[["dài"], ["một"]]], 9, {}, "center");
  flow.blocks[0].rows[0].cells[1].blocks = [lines(1)];
  const second = page(0, { divided: true, cuts: [cut(0, 0, 0, 4)] });
  const [moved] = breaksOf(flow, [page(0), second], boxes).moved;
  // The row starts at 601 and ends at 699. Margins take 4 of that, and the text 22.
  expect(moved.node.textContent).toBe("một");
  expect(moved.margin).toBe((98 - 4 - 22) / 2);
});

it("finds the cells of a row, also those that start above it", () => {
  const { source } = start([[["gộp"], ["a"]], [["b"]], [["c"], ["d"]]], 1, { gộp: 2 });
  expect(cellsAcross(source.node, 1)).toMatchObject([
    { top: 0, bottom: 2, index: 0 },
    { top: 1, bottom: 2, index: 0 },
  ]);
  expect(cellsAcross(source.node, 2)).toMatchObject([{ top: 2, index: 0 }, { top: 2, index: 1 }]);
});

it("prints the parts of a divided row with the header above", () => {
  const { block, source } = start([[["đầu"], ["b"]], [["dài"], ["một", "hai"]], [["x"], ["y"]]], 9);
  const cuts = [cut(1, 0, 0, 4), cut(1, 1, 1, 0)];
  const second = page(1, { divided: true, header: 20, cuts });
  const above = copyPart(source, block, null, second);
  expect(textsOf(above)).toEqual([["đầu", "b"], ["dài", "một"]]);
  const below = copyPart(source, block, second, null);
  expect(textsOf(below)).toEqual([["đầu", "b"], ["dài", "hai"], ["x", "y"]]);

  // Four of nine lines, with the space above. The others are cut off.
  const [top, bottom] = [above, below].map((t) => t.querySelector<HTMLElement>(".cell-part")!);
  expect(top.style.height).toBe("45px");
  expect(bottom.style.height).toBe("57px");
  expect((bottom.firstElementChild as HTMLElement).style.marginTop).toBe("-45px");
});

it("prints merged cells on both pages", () => {
  const rows = [[["gộp"], ["a"]], [["b"]], [["c"]], [["d"], ["e"]]];
  const { block, source } = start(rows, 9, { gộp: 3 });
  // Between two rows: the one below moves cell by cell.
  const second = page(2, { cuts: [cut(0, 0, 0, 6), cut(2, 0, 0, 0)] });
  const above = copyPart(source, block, null, second);
  expect(textsOf(above)).toEqual([["gộp", "a"], ["b"]]);
  expect(above.querySelector("td")!.rowSpan).toBe(2);
  const below = copyPart(source, block, second, null);
  expect(textsOf(below)).toEqual([["gộp", "c"], ["d", "e"]]);
  expect(below.querySelector("td")!.rowSpan).toBe(1);
});

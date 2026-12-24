import { expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { FlowBlock, FlowPage } from "../../../ipc/layout";
import type { PageBox } from "../../../shared/document/pageBoxes";
import { documentExtensions } from "../extensions";
import { blankLines, breaksOf, noBreaks } from "./breaks";
import type { Source } from "./flow";

const boxes: PageBox[] = [0, 1000, 2000].map((top) => ({
  top, bottom: top + 900, textTop: top + 100, textBottom: top + 800,
  left: 0, right: 794, textLeft: 96, textRight: 698, section: 0, number: 1, pages: "default",
}));
const paragraph = (before = 0, after = 0): FlowBlock => ({
  type: "paragraph", before, after, parts: [[10, 10]],
  keepNext: false, keepLines: false, pageBreakBefore: false, widowControl: true,
});
const row = { height: 300, minHeight: 0, header: false, cantSplit: false, keepNext: false, cells: [] };
const table: FlowBlock = { type: "table", edge: 0, below: 0, rows: [row, row] };
const schema = getSchema(documentExtensions);
const nodeOf = (...content: object[]): Node => schema.nodeFromJSON({ type: "paragraph", content });
const text = { type: "text", text: "ab" };
const source = (stiff = false, node = nodeOf(text)) => ({ stiff, node }) as Source;
const page = (block: number, line: number, used: number): FlowPage => ({
  start: { block, line }, section: 0, first: false, used, header: 0, above: 0, divided: false, cuts: [],
});

it("leaves holes in the text from the last line to the next page", () => {
  const flow = { blocks: [paragraph(), paragraph()], sources: [source(), source()] };
  const pages = [page(0, 0, 650), page(1, 1, 700), page(1, 0, 20)];
  expect(breaksOf(flow, pages, boxes)).toEqual({
    ...noBreaks(),
    holes: [[753, 1100], [1803, 2100]],
  });
});

it("leaves the space above a section break out of the hole", () => {
  const flow = { blocks: [paragraph(0, 20), paragraph()], sources: [source(), source()] };
  const breaks = breaksOf(flow, [page(0, 0, 650), { ...page(1, 0, 20), first: true }], boxes);
  expect(breaks.holes).toEqual([[773, 1100]]);
});

it("moves the rows of a table apart", () => {
  const flow = { blocks: [table], sources: [source()] };
  const breaks = breaksOf(flow, [page(0, 0, 600), page(0, 1, 300)], boxes);
  expect(breaks.gaps).toMatchObject([{ row: 1, height: 400 }]);
  expect(breaks.holes).toEqual([]);
  // The rows that repeat need room, too.
  const second = { ...page(0, 1, 300), header: 50 };
  expect(breaksOf(flow, [page(0, 0, 600), second], boxes).gaps).toMatchObject([{ height: 450 }]);
});

it("moves a paragraph together with the line above it", () => {
  const flow = { blocks: [paragraph(0, 20), paragraph(15)], sources: [source(), source(true)] };
  const breaks = breaksOf(flow, [page(0, 0, 600), page(1, 0, 20)], boxes);
  // Its own space above goes into the margin of the page.
  expect(breaks.moved).toMatchObject([{ margin: 365 }]);
  // It stays at the start of a section.
  const kept = breaksOf(flow, [page(0, 0, 600), { ...page(1, 0, 35), above: 15 }], boxes);
  expect(kept.moved).toMatchObject([{ margin: 380 }]);
  expect(breaks.holes).toEqual([]);
});

it("finds the lines of a paragraph that have nothing in them", () => {
  const [line, page] = [{ type: "hardBreak" }, { type: "pageBreak" }];
  expect(blankLines(nodeOf(text))).toEqual([]);
  expect(blankLines(nodeOf(text, line, text))).toEqual([]);
  expect(blankLines(nodeOf(text, line, line, text))).toEqual([3]);
  expect(blankLines(nodeOf(line, text, line))).toEqual([0, 4]);
  expect(blankLines(nodeOf(text, page, page))).toEqual([3]);
  // Pictures in front of the text take no room in it.
  const float = { type: "image", attrs: { id: "a", width: 1, height: 1, float: { behind: false } } };
  expect(blankLines(nodeOf(float))).toEqual([1]);
  expect(blankLines(nodeOf(float, float))).toEqual([2]);
  expect(blankLines(nodeOf(float, text))).toEqual([]);
  expect(blankLines(nodeOf(float, line, text))).toEqual([1]);
});

it("marks paragraphs with empty lines where a page ends", () => {
  const blank = nodeOf(text, { type: "hardBreak" }, { type: "hardBreak" }, text);
  const flow = { blocks: [paragraph(), paragraph()], sources: [source(false, blank), source(false, blank)] };
  expect(breaksOf(flow, [page(0, 0, 650), page(1, 1, 20)], boxes).blank).toMatchObject([{ node: blank }]);
});

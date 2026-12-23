import { invoke } from "@tauri-apps/api/core";
import type { FloatPlace } from "./types";

/** Mirrors `bubu-layout`. Lengths are CSS pixels of a page that is not zoomed. */
export type FlowBlock =
  | {
      type: "paragraph";
      before: number;
      after: number;
      /** Heights of the lines, divided by page breaks. */
      parts: number[][];
      keepNext: boolean;
      keepLines: boolean;
      pageBreakBefore: boolean;
      widowControl: boolean;
    }
  | FlowTable;

export interface FlowTable {
  type: "table";
  /** The parts of the outer lines that are not in the rows, at the top and the bottom. */
  edge: number;
  below: number;
  rows: FlowRow[];
}

export interface FlowRow {
  /** Zero when it is on two pages at the moment, so that only its cells tell. */
  height: number;
  minHeight: number;
  header: boolean;
  cantSplit: boolean;
  keepNext: boolean;
  /** Those that start in this row. A row without any cannot be divided. */
  cells: FlowCell[];
}

export interface FlowCell {
  /** Number of rows it reaches over. */
  span: number;
  /** Margins and lines above and below the text. */
  top: number;
  bottom: number;
  blocks: FlowBlock[];
}

export interface FlowSection {
  /** Index of its first block. */
  start: number;
  /** It goes on below the section before, on the same page. */
  continuous: boolean;
  /** Room for text on the first page, and on all others. */
  firstHeight: number;
  height: number;
}

export interface Flow {
  sections: FlowSection[];
  blocks: FlowBlock[];
}

/** Where the text of a cell moves from one page to the next. */
export interface FlowCut {
  row: number;
  /** Index among the cells that start in that row. */
  cell: number;
  /** The first line on the new page. The block is one of the cell. */
  at: { block: number; line: number };
  /** Where the text above it ends, from the top of the page before. */
  end: number;
  /** Where it goes on, from the top of the new page. */
  top: number;
  /** Where the text of the cell starts, and on which page. */
  originPage: number;
  origin: number;
}

export interface FlowPage {
  /** The first line or row on the page. */
  start: { block: number; line: number };
  /** Index of the section that says how the page looks. */
  section: number;
  /** The first page of that section. */
  first: boolean;
  /** From the top of the text area to the end of the last line. */
  used: number;
  /** Height of the rows that repeat above the first one. */
  header: number;
  /** Space above the first line that counts here, as it starts a section. */
  above: number;
  /** The first row has another part on the page before. */
  divided: boolean;
  /**
   * Cells with text that moves here from the page before, one by one. Without any, there
   * can be room between the rows.
   */
  cuts: FlowCut[];
}

/** Decides where pages end. */
export const paginate = (flow: Flow) => invoke<FlowPage[]>("paginate", { flow });

export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What is around the place in the text that a picture belongs to. */
export interface Surroundings {
  page: Area;
  /** The room between the margins. */
  text: Area;
  /** The room for text in the table cell around it. */
  cell: Area | null;
  odd: boolean;
  paragraph: number;
  lineTop: number;
  lineBottom: number;
  character: number;
}

export interface Floating {
  width: number;
  height: number;
  float: FloatPlace;
  around: Surroundings;
  /** Length of one EMU. */
  emu: number;
}

/** Left and top edges of pictures that stand freely on a page. */
export const placeFloats = (floats: Floating[]) =>
  invoke<[number, number][]>("place_floats", { floats });

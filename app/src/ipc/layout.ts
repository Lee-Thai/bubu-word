import { invoke } from "@tauri-apps/api/core";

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
  | { type: "table"; rows: { height: number; joined: boolean }[] };

export interface Flow {
  firstHeight: number;
  height: number;
  blocks: FlowBlock[];
}

export interface FlowPage {
  /** The first line or row on the page. */
  start: { block: number; line: number };
  /** From the top of the text area to the end of the last line. */
  used: number;
}

/** Decides where pages end. */
export const paginate = (flow: Flow) => invoke<FlowPage[]>("paginate", { flow });

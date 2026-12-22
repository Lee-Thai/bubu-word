import type { ParagraphProps } from "../../ipc/types";
import type { Indents } from "../../shared/document/indents";
import { TWIPS_PER_CM } from "../../shared/document/page";

export const HANDLES = ["first", "hanging", "left", "right"] as const;
export type Handle = (typeof HANDLES)[number];

/** Where the text may go, in twips from the left edge of the paper. */
export interface Area {
  left: number;
  right: number;
}

const STEP = TWIPS_PER_CM / 4;
/** How close to a margin it catches, in twips. */
const CATCH = 80;
/** The least room that stays for text. */
const LEAST = 360;

/** Moves to the nearest quarter of a centimetre, or to one of `places` when close by. */
export function snap(value: number, places: number[], fine: boolean): number {
  if (fine) return Math.round(value);
  const place = places.find((p) => Math.abs(p - value) < CATCH);
  return place ?? Math.round(Math.round(value / STEP) * STEP);
}

/** Place of a handle, from the left end of the text area. */
export function handleAt(handle: Handle, { left, right, first }: Indents, width: number): number {
  if (handle === "first") return left + first;
  return handle === "right" ? width - right : left;
}

/** Keeps a handle on the paper and leaves some room for text. */
export function limited(handle: Handle, at: number, now: Indents, { left, right }: Area, paper: number) {
  const width = right - left;
  const end = width - now.right;
  if (handle === "right") {
    return Math.min(paper - left, Math.max(at, Math.max(now.left, now.left + now.first) + LEAST));
  }
  // The box moves the first line as well, which has to stay on the paper too.
  const ahead = handle === "left" ? now.first : 0;
  return Math.max(-left - Math.min(0, ahead), Math.min(at, end - LEAST - Math.max(0, ahead)));
}

/** The indents after a handle was moved. Only what it stands for changes. */
export function moved(handle: Handle, at: number, now: Indents, width: number): ParagraphProps {
  switch (handle) {
    case "first":
      return { indentFirst: at - now.left };
    case "hanging":
      // The first line stays where it is.
      return { indentLeft: at, indentFirst: now.left + now.first - at };
    case "left":
      return { indentLeft: at };
    case "right":
      return { indentRight: width - at };
  }
}

import { create } from "zustand";
import type { ParagraphProps, RunProps } from "../../ipc/types";

/** Formatting picked up by the format painter. */
export interface PaintedFormat {
  /** The document it comes from. Styles and lists mean nothing in another one. */
  token: string;
  /** How the text looks, with its styles taken into account. */
  run: RunProps;
  /** Attributes of the paragraph. Null if only a part of its text was picked. */
  paragraph: { [K in keyof ParagraphProps]: ParagraphProps[K] | null } | null;
}

interface Painter {
  format: PaintedFormat | null;
  /** Stays on until it is switched off. */
  keep: boolean;
  start: (format: PaintedFormat, keep: boolean) => void;
  stop: () => void;
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  // Only this ends, not also the editing of a header, for example.
  e.preventDefault();
  e.stopPropagation();
  useFormatPainter.getState().stop();
}

export const useFormatPainter = create<Painter>((set) => ({
  format: null,
  keep: false,
  start: (format, keep) => {
    window.addEventListener("keydown", onKeyDown, true);
    document.documentElement.dataset.painting = "";
    set({ format, keep });
  },
  stop: () => {
    window.removeEventListener("keydown", onKeyDown, true);
    delete document.documentElement.dataset.painting;
    set({ format: null, keep: false });
  },
}));

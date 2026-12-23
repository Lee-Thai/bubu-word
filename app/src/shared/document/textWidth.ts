import type { RunProps } from "../../ipc/types";

let context: CanvasRenderingContext2D | null | undefined;

const known = new Map<string, number>();

/** Numbers of a long document. Starting over is cheaper than keeping an order. */
const MOST = 5000;

/** Width of a short text in CSS pixels, 0 where nothing can be measured. */
export function textWidth(text: string, { bold, italic, size }: RunProps, family: string): number {
  const font = `${italic ? "italic" : "normal"} ${bold ? "bold" : "normal"} ${(size ?? 24) / 2}pt ${family}`;
  const key = `${font}\n${text}`;
  let width = known.get(key);
  if (width === undefined) {
    if (context === undefined) {
      context = document.createElement("canvas").getContext("2d") ?? null;
    }
    if (!context) return 0;
    context.font = font;
    width = context.measureText(text).width;
    if (known.size >= MOST) known.clear();
    known.set(key, width);
  }
  return width;
}

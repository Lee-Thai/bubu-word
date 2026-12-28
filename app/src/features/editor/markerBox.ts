import type { Node } from "@tiptap/pm/model";
import type { NumberingLevel, RunProps } from "../../ipc/types";
import { effectiveTabs, nextStop } from "../../shared/document/tabs";
import { textWidth } from "../../shared/document/textWidth";
import { twipsToPx } from "../../shared/document/units";
import { paragraphStyle, useDocumentInfo } from "../../shared/state/documentInfo";
import { cssFont, markCss, paragraphCss } from "./cssProps";

const px = (twips: number) => twipsToPx(twips);
const twips = (pixels: number) => pixels / twipsToPx(1);
const css = (pixels: number) => `${+pixels.toFixed(3)}px`;

/** Widths are measured, so a number that just fits must not lose to rounding. */
const SLACK = 0.5;

/**
 * How the number of a paragraph is drawn. The text goes on at the next tab stop after it,
 * which is the hanging indent unless the number is wider than that.
 */
export function markerCss(
  node: Node,
  { text, level }: { text: string; level: NumberingLevel },
): Record<string, string> {
  const { attrs } = node;
  // Indents come from the list level unless the paragraph sets its own.
  const left = attrs.indentLeft ?? level.indentLeft;
  const first = attrs.indentFirst ?? level.indentFirst;
  const mark: RunProps = { ...attrs.mark, ...level.run };
  const run = { ...paragraphStyle(useDocumentInfo.getState().styles, attrs.style)?.run, ...mark };
  const family = cssFont(run.font ?? "Times New Roman", run.fontAsian);
  const width = (part: string) => textWidth(part, run, family);

  const number = width(text);
  const before = level.align === "right" ? number : level.align === "center" ? number / 2 : 0;
  const start = left + first;
  const end = start + twips(number - before);
  let room = 0;
  if (level.suffix === "space") room = width(" ");
  else if (level.suffix !== "nothing") {
    const tabs = [...effectiveTabs(attrs), ...(level.tabs ?? [])];
    room = px(nextStop(end - SLACK, tabs, first < 0 ? left : null).pos - end);
  }

  const result = paragraphCss({ indentLeft: left, indentFirst: first });
  result["--marker-start"] = css(px(first) - before);
  result["--marker-shift"] = css(-before);
  result["--marker-width"] = css(Math.max(0, number + room));
  result["--marker-end"] = css(px(first) - before + Math.max(0, number + room));
  for (const [name, value] of Object.entries(markCss(mark))) result[`--marker-${name}`] = value;
  return result;
}

import type { ParagraphProps, RunProps } from "../../ipc/types";
import { twipsToPx } from "../../shared/document/units";

/**
 * "Single" spacing in Word is the natural line height of the font, about 1.15 em for
 * Arial and Times New Roman. A fixed ratio keeps macOS and Windows identical.
 */
const SINGLE_LINE = 1.15;

export const cssFont = (font: string) =>
  `"${font.replace(/["\\\n]/g, "")}", "Times New Roman", serif`;

export function paragraphCss(p: ParagraphProps): Record<string, string> {
  const css: Record<string, string> = {};
  if (p.align) css["text-align"] = p.align;
  if (p.indentLeft != null) css["margin-left"] = `${twipsToPx(p.indentLeft)}px`;
  if (p.indentRight != null) css["margin-right"] = `${twipsToPx(p.indentRight)}px`;
  if (p.indentFirst != null) css["text-indent"] = `${twipsToPx(p.indentFirst)}px`;
  // Padding, because Word adds both spacings while CSS margins would collapse.
  if (p.spaceBefore != null) css["padding-top"] = `${twipsToPx(p.spaceBefore)}px`;
  if (p.spaceAfter != null) css["padding-bottom"] = `${twipsToPx(p.spaceAfter)}px`;
  if (p.line) {
    css["line-height"] =
      p.line.rule === "auto"
        ? String(+((p.line.value / 240) * SINGLE_LINE).toFixed(4))
        : `${twipsToPx(p.line.value)}px`;
  }
  return css;
}

export function runCss(r: RunProps): Record<string, string> {
  const css: Record<string, string> = {};
  if (r.font) css["font-family"] = cssFont(r.font);
  if (r.size) css["font-size"] = `${r.size / 2}pt`;
  if (r.color) css.color = `#${r.color}`;
  if (r.shading) css["background-color"] = `#${r.shading}`;
  if (r.highlight) css["background-color"] = `var(--highlight-${r.highlight})`;
  if (r.bold != null) css["font-weight"] = r.bold ? "bold" : "normal";
  if (r.italic != null) css["font-style"] = r.italic ? "italic" : "normal";
  // Only styles get here with these; text uses marks of its own.
  const lines = [
    r.underline && r.underline !== "none" ? "underline" : "",
    r.strike ? "line-through" : "",
  ].filter(Boolean);
  if (lines.length) css["text-decoration"] = lines.join(" ");
  return css;
}

/** Formatting of a paragraph mark, as far as list numbers and empty lines show it. */
export function markCss({ font, size, color, bold, italic }: RunProps): Record<string, string> {
  return runCss({ font, size, color, bold, italic });
}

export const cssText = (css: Record<string, string>) =>
  Object.entries(css)
    .map(([name, value]) => `${name}: ${value}`)
    .join("; ");

import type { Border, ParagraphBorders, ParagraphProps, RunProps } from "../../ipc/types";
import { isVisible } from "../../shared/document/tables";
import { twipsToPx } from "../../shared/document/units";

/**
 * "Single" spacing in Word is the natural line height of the font, about 1.15 em for
 * Arial and Times New Roman. A fixed ratio keeps macOS and Windows identical.
 */
const SINGLE_LINE = 1.15;

const quoted = (font: string) => `"${font.replace(/["\\\n]/g, "")}"`;

/** Characters that the first font does not have take the next one. */
export const cssFont = (font: string, asian?: string | null) =>
  [...new Set([quoted(font), quoted(asian ?? font), '"Times New Roman"']), "serif"].join(", ");

/** Text with a font for Asian characters only takes the other one from its style. */
const cssAsianFont = (asian: string) =>
  `var(--font-latin, "Times New Roman"), ${quoted(asian)}, "Times New Roman", serif`;

const CSS_STYLES: Record<string, string> = {
  dotted: "dotted", dashed: "dashed", dashSmallGap: "dashed", dotDash: "dashed",
  dotDotDash: "dashed", double: "double",
};

/** Width of a line in points. */
function lineWidth({ style, size }: Border) {
  // Word gives the width of one line. CSS wants both lines and the gap.
  return (Math.max(size, 2) / 8) * (CSS_STYLES[style] === "double" ? 3 : 1);
}

export const lineCss = (line: Border) =>
  `${lineWidth(line)}pt ${CSS_STYLES[line.style] ?? "solid"} ${line.color ? `#${line.color}` : "currentColor"}`;

/**
 * Borders are drawn by a box of their own (`p::after` in editor.css), because the
 * spacing of a paragraph is padding and has to stay outside of them.
 */
function bordersCss(borders: ParagraphBorders): Record<string, string> {
  const css: Record<string, string> = { position: "relative", "--border-box": '""' };
  for (const side of ["top", "right", "bottom", "left", "between"] as const) {
    const line = borders[side];
    if (!line || !isVisible(line)) continue;
    css[`--border-${side}`] = lineCss(line);
    const room = `${lineWidth(line) + line.space}pt`;
    if (side === "top") {
      css["--room-top"] = room;
      css["padding-top"] = `calc(var(--space-before, 0px) + ${room})`;
    } else if (side === "bottom") {
      css["--room-bottom"] = room;
      css["padding-bottom"] = `calc(var(--space-after, 0px) + ${room})`;
    } else if (side === "between") css["--between-room"] = room;
    else css[`--border-out-${side}`] = `-${room}`;
  }
  return css;
}

export function paragraphCss(p: ParagraphProps): Record<string, string> {
  const css: Record<string, string> = {};
  if (p.align) css["text-align"] = p.align;
  if (p.indentLeft != null) css["margin-left"] = `${twipsToPx(p.indentLeft)}px`;
  if (p.indentRight != null) css["margin-right"] = `${twipsToPx(p.indentRight)}px`;
  if (p.indentFirst != null) css["text-indent"] = `${twipsToPx(p.indentFirst)}px`;
  // Padding, so that borders and lists can be placed in it. `extensions/spacing.ts` takes
  // away what neighbors share.
  for (const [name, side, value] of [
    ["before", "top", p.spaceBefore],
    ["after", "bottom", p.spaceAfter],
  ] as const) {
    if (value == null) continue;
    css[`--space-${name}`] = `${twipsToPx(value)}px`;
    css[`padding-${side}`] = `${twipsToPx(value)}px`;
  }
  if (p.borders) Object.assign(css, bordersCss(p.borders));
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
  if (r.font) css["font-family"] = cssFont(r.font, r.fontAsian);
  else if (r.fontAsian) css["font-family"] = cssAsianFont(r.fontAsian);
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

/** Formatting of a style, for text that sets only a part of it. */
export function styleRunCss(r: RunProps): Record<string, string> {
  return r.font ? { ...runCss(r), "--font-latin": quoted(r.font) } : runCss(r);
}

/** Formatting of a paragraph mark, as far as list numbers and empty lines show it. */
export function markCss(props: RunProps): Record<string, string> {
  const { font, fontAsian, size, color, bold, italic } = props;
  return runCss({ font, fontAsian, size, color, bold, italic });
}

export const cssText = (css: Record<string, string>) =>
  Object.entries(css)
    .map(([name, value]) => `${name}: ${value}`)
    .join("; ");

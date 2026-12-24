import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { tableStyle } from "../../../shared/document/tables";
import { twipsToPx } from "../../../shared/document/units";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { cssText } from "../cssProps";
import { parseColor } from "../extensions/runStyle";
import { cellMargins, hasBorders } from "./cellCss";

const attributes = (names: string[], defaults: Record<string, unknown> = {}) =>
  Object.fromEntries(
    [...names, ...Object.keys(defaults)].map((name) => [
      name,
      { default: defaults[name] ?? null, rendered: false, parseHTML: () => null },
    ]),
  );

/** Attributes as JSON, for copying inside the app. */
function ownData(attrs: Record<string, unknown>) {
  const set = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== null));
  return JSON.stringify({ ...set, token: useDocumentInfo.getState().token });
}

/** Raw XML and style ids only fit the document they were copied from. */
function parseOwn(element: HTMLElement): Record<string, unknown> | null {
  try {
    const { token, ...attrs } = JSON.parse(element.getAttribute("data-t") ?? "");
    return token === useDocumentInfo.getState().token ? attrs : null;
  } catch {
    return null;
  }
}

const span = (value: string | null) => Math.min(Math.max(Number(value) || 1, 1), 63);

/** Where a table stands between the margins, in CSS pixels. The indent only counts on the left. */
export function tablePlace(table: PmNode) {
  const { grid, align, indent } = table.attrs;
  const outdent = useDocumentInfo.getState().tablesOutdented ? cellMargins(table).left : 0;
  return {
    align: align as string | null,
    indent: twipsToPx((indent ?? 0) - outdent),
    width: twipsToPx((grid as number[]).reduce((sum, w) => sum + w, 0)),
  };
}

/** Widths live in the grid of the table, as in .docx, and not in the cells. */
export const TableNode = Node.create({
  name: "table",
  group: "block",
  content: "tableRow+",
  isolating: true,

  addAttributes: () =>
    attributes(["style", "align", "indent", "borders", "cellMargins", "extra"], { grid: [] }),

  parseHTML: () => [
    {
      tag: "table",
      getAttrs: (el) =>
        parseOwn(el) ?? {
          // Set when the pasted HTML is prepared.
          grid: JSON.parse(el.dataset.grid ?? "[]"),
          style: el.dataset.style ?? null,
        },
    },
  ],

  renderHTML({ node, HTMLAttributes }) {
    const { grid, style } = node.attrs;
    const { align, indent, width } = tablePlace(node);
    const css: Record<string, string> = { width: `${width}px` };
    if (align === "center" || align === "right") css["margin-left"] = "auto";
    if (align === "center") css["margin-right"] = "auto";
    css["margin-left"] ??= `${indent}px`;
    const own: Record<string, string> = { "data-t": ownData(node.attrs), style: cssText(css) };
    const styleId = tableStyle(style)?.id;
    if (styleId) own["data-table-style"] = styleId;
    // Cell borders are decorations. This tells other apps whether there are any.
    if (hasBorders(node)) own.border = "1";
    const cols = (grid as number[]).map((w) => ["col", { style: `width: ${twipsToPx(w)}px` }]);
    return [
      "table",
      mergeAttributes(HTMLAttributes, own),
      ["colgroup", ...cols],
      ["tbody", 0],
    ];
  },
});

export const TableRow = Node.create({
  name: "tableRow",
  content: "tableCell*",

  addAttributes: () => attributes(["height", "header", "cantSplit", "extra"]),

  parseHTML: () => [{ tag: "tr", getAttrs: (el) => parseOwn(el) ?? {} }],

  renderHTML({ node, HTMLAttributes }) {
    const own: Record<string, string> = { "data-t": ownData(node.attrs) };
    if (node.attrs.height) own.style = `height: ${twipsToPx(node.attrs.height.value)}px`;
    return ["tr", mergeAttributes(HTMLAttributes, own), 0];
  },
});

export const TableCell = Node.create({
  name: "tableCell",
  content: "block+",
  isolating: true,

  addAttributes: () =>
    attributes(["borders", "shading", "vAlign", "margins", "extra"], {
      // The names the table library works with.
      colspan: 1,
      rowspan: 1,
      colwidth: null,
    }),

  parseHTML: () => [
    {
      tag: "td, th",
      getAttrs: (el) => ({
        ...(parseOwn(el) ?? {
          shading: parseColor(el.style.backgroundColor),
          vAlign: { middle: "center", bottom: "bottom" }[el.style.verticalAlign] ?? null,
        }),
        colspan: span(el.getAttribute("colspan")),
        rowspan: span(el.getAttribute("rowspan")),
      }),
    },
  ],

  renderHTML({ node, HTMLAttributes }) {
    const { colspan, rowspan, shading, vAlign } = node.attrs;
    const own: Record<string, string> = { "data-t": ownData(node.attrs) };
    if (colspan > 1) own.colspan = String(colspan);
    if (rowspan > 1) own.rowspan = String(rowspan);
    const css: Record<string, string> = {};
    if (shading) css["background-color"] = `#${shading}`;
    if (vAlign) css["vertical-align"] = vAlign === "center" ? "middle" : vAlign;
    if (Object.keys(css).length > 0) own.style = cssText(css);
    return ["td", mergeAttributes(HTMLAttributes, own), 0];
  },
});

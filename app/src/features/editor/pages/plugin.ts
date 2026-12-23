import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { blankLines, type Breaks } from "./breaks";
import type { Hole } from "./flow";
import { drawHoles } from "./holes";
import { holdsScroll } from "./scroll";
import { sideDecorations } from "./sides";

const key = new PluginKey<DecorationSet>("pages");
const sidesKey = new PluginKey<DecorationSet>("pageSides");

/** A row that only takes room. It is no part of the document. */
function gapRow(columns: number, height: number) {
  const row = document.createElement("tr");
  row.className = "page-gap";
  row.contentEditable = "false";
  const cell = row.insertCell();
  cell.colSpan = Math.max(1, columns);
  cell.style.height = `${height}px`;
  return row;
}

/** Text in a cell flows around these, like the text of the page around its own. */
function cellHoles(holes: Hole[]) {
  const host = document.createElement("div");
  host.className = "page-holes";
  host.contentEditable = "false";
  drawHoles(host, holes);
  return host;
}

const round = (value: number) => Math.round(value * 100) / 100;

function blankLine() {
  const line = document.createElement("span");
  line.className = "blank-line";
  return line;
}

const rowStart = (table: Node, pos: number, row: number) => {
  let at = pos + 1;
  for (let i = 0; i < row; i++) at += table.child(i).nodeSize;
  return at;
};

/** What decorations are and where, so that two sets of them can be compared. */
const describe = (set: DecorationSet) =>
  set
    .find()
    .map(({ from, to, spec }) => `${from}-${to} ${spec.key}`)
    .sort()
    .join();

/**
 * Makes room in tables, and above paragraphs that move as a whole. Returns whether that
 * changed anything. What is there now has moved along with the text, so it can be in
 * another place than the last layout put it.
 */
export function showBreaks(view: EditorView, { gaps, moved, blank, cells }: Breaks): boolean {
  const found = gaps.map(({ node, pos, row, height }) => {
    const columns = (node.attrs.grid as number[]).length;
    const rounded = round(height);
    return Decoration.widget(rowStart(node, pos, row), () => gapRow(columns, rounded), {
      key: `gap-${columns}-${rounded}`,
      side: -1,
      ignoreSelection: true,
    });
  });
  for (const { node, pos, margin } of moved) {
    const style = `--page-top: ${round(margin)}px`;
    const attrs = { class: "page-top", style };
    found.push(Decoration.node(pos, pos + node.nodeSize, attrs, { key: style }));
  }
  for (const { node, pos, holes } of cells) {
    const attrs = { class: "cell-cut" };
    found.push(Decoration.node(pos, pos + node.nodeSize, attrs, { key: "cell-cut" }));
    if (holes.length === 0) continue;
    const rounded = holes.map(([top, bottom]): Hole => [round(top), round(bottom)]);
    found.push(
      Decoration.widget(pos + 1, () => cellHoles(rounded), {
        key: `holes-${rounded.join("-")}`,
        side: -1,
        ignoreSelection: true,
      }),
    );
  }
  for (const { node, pos } of blank) {
    for (const offset of blankLines(node)) {
      const at = pos + 1 + offset;
      found.push(
        offset < node.content.size
          ? Decoration.inline(at, at + 1, { nodeName: "span", class: "blank-line" }, { key: "blank" })
          : Decoration.widget(at, blankLine, { key: "blank-line", side: 1, ignoreSelection: true }),
      );
    }
  }
  const now = key.getState(view.state);
  if (!now) return false;
  const next = DecorationSet.create(view.state.doc, found);
  if (describe(now) === describe(next)) return false;
  view.dispatch(view.state.tr.setMeta(key, next).setMeta("addToHistory", false));
  return true;
}

/** Holds what `showBreaks` made until the next layout, and the margins of the sections. */
export const PageBreaks = Extension.create({
  name: "pageBreaks",

  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, value) => tr.getMeta(key) ?? value.map(tr.mapping, tr.doc),
      },
      props: {
        decorations: (state) => key.getState(state),
        handleScrollToSelection: holdsScroll,
      },
    }),
    new Plugin<DecorationSet>({
      key: sidesKey,
      state: {
        init: (_, state) => sideDecorations(state.doc),
        apply: (tr, old) => (tr.docChanged ? sideDecorations(tr.doc) : old),
      },
      props: { decorations: (state) => sidesKey.getState(state) },
    }),
  ],
});

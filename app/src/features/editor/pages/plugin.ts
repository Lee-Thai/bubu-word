import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { blankLines, type Breaks } from "./breaks";
import type { Source } from "./flow";

const key = new PluginKey<DecorationSet>("pages");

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
export function showBreaks(
  view: EditorView,
  { gaps, moved, blank }: Breaks,
  sources: Source[],
): boolean {
  const found = gaps.map(({ block, row, height }) => {
    const { node, pos } = sources[block];
    const columns = (node.attrs.grid as number[]).length;
    const rounded = Math.round(height * 100) / 100;
    return Decoration.widget(rowStart(node, pos, row), () => gapRow(columns, rounded), {
      key: `gap-${columns}-${rounded}`,
      side: -1,
      ignoreSelection: true,
    });
  });
  for (const { block, margin } of moved) {
    const { node, pos } = sources[block];
    const style = `--page-top: ${Math.round(margin * 100) / 100}px`;
    const attrs = { class: "page-top", style };
    found.push(Decoration.node(pos, pos + node.nodeSize, attrs, { key: style }));
  }
  for (const block of blank) {
    const { node, pos } = sources[block];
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

/** Holds what `showBreaks` made until the next layout. */
export const PageBreaks = Extension.create({
  name: "pageBreaks",

  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, value) => tr.getMeta(key) ?? value.map(tr.mapping, tr.doc),
      },
      props: { decorations: (state) => key.getState(state) },
    }),
  ],
});

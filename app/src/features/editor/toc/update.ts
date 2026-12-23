import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { formatNumber } from "../../../shared/document/page";
import type { PageBox } from "../../../shared/document/pageBoxes";
import { pageAround, sectionSpots } from "../../../shared/document/sections";
import { allTocs } from "../../../shared/document/toc";
import { pagesIn } from "../pages/layout";
import { entryNodes } from "./entries";
import { headingsFor, ownBookmark } from "./headings";

/** Time without an edit before the entries follow. */
export const DELAY = 1000;

/** Page numbers can move lines, which moves headings again. That settles at once. */
const MAX_ROUNDS = 4;

type Meta = "update" | "now" | "pages";

/** Whether the user edited the document since it was opened, and what is still to do. */
interface Pending {
  edited: boolean;
  /** Counts edits that the entries do not show yet. */
  edits: number;
  now: boolean;
}

const key = new PluginKey<Pending>("toc");

/** Asks for page numbers right away, after a table of contents was inserted or changed. */
export const updateNow = (tr: Transaction) => tr.setMeta(key, "now" satisfies Meta);

const newBookmark = (used: Set<string>) => {
  let name: string;
  do name = `_Toc${100_000_000 + Math.floor(Math.random() * 900_000_000)}`;
  while (used.has(name));
  return name;
};

/** Replaces only the lines that differ, so that the cursor stays where it is. */
function replaceLines(tr: Transaction, pos: number, old: Node, next: Node) {
  if (old.eq(next)) return;
  let [first, last] = [0, 0];
  const most = Math.min(old.childCount, next.childCount);
  while (first < most && old.child(first).eq(next.child(first))) first++;
  while (
    last < most - first &&
    old.child(old.childCount - 1 - last).eq(next.child(next.childCount - 1 - last))
  ) {
    last++;
  }
  const offset = (node: Node, index: number) => {
    let at = 0;
    for (let i = 0; i < index; i++) at += node.child(i).nodeSize;
    return at;
  };
  const from = pos + 1 + offset(old, first);
  const to = pos + 1 + offset(old, old.childCount - last);
  const lines = next.content.cut(offset(next, first), offset(next, next.childCount - last));
  tr.replaceWith(from, to, lines);
}

/** Changes all tables of contents in `tr` to fit the headings. */
export function fillTocs(tr: Transaction, pageOf: ((pos: number) => PageBox) | null) {
  const sections = sectionSpots(tr.doc);
  // From the last one on, so that the places of the others stay right.
  for (const { pos, node } of allTocs(tr.doc).reverse()) {
    const headings = headingsFor(tr.doc, node.attrs.code);
    const used = new Set<string>();
    const entries = headings.map(({ pos: at, node: heading, level, text }) => {
      let bookmark = ownBookmark(heading);
      if (!bookmark || used.has(bookmark)) {
        bookmark = newBookmark(used);
        tr.setNodeAttribute(at, "bookmark", bookmark);
      }
      used.add(bookmark);
      const { number, section } = pageOf?.(at) ?? { number: sections[0].page?.numberStart ?? 1, section: 0 };
      const format = sections[Math.min(section, sections.length - 1)].page?.numberFormat ?? "decimal";
      const shown = formatNumber(number, format);
      return { level, text, bookmark, page: shown };
    });
    const page = pageAround(tr.doc.resolve(pos));
    replaceLines(tr, pos, node, node.copy(entryNodes(tr.doc.type.schema, entries, node, page)));
  }
}

/** Runs at once, whatever is still being typed. */
function update(view: EditorView) {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { tr } = view.state;
    fillTocs(tr, pagesIn(view));
    tr.setMeta(key, "update" satisfies Meta);
    // Undo goes back to what the user did, not to an old table of contents.
    tr.setMeta("addToHistory", false);
    view.dispatch(tr);
    if (!tr.docChanged) return;
  }
}

/** Headings may be on other pages now. A file that was only opened stays as it is. */
export function followPages(view: EditorView) {
  if (!key.getState(view.state)?.edited || allTocs(view.state.doc).length === 0) return;
  view.dispatch(view.state.tr.setMeta(key, "pages" satisfies Meta));
}

/** For saving and printing. A file that was only opened keeps the numbers of Word. */
export function updateToc(view: EditorView) {
  if (key.getState(view.state)?.edited && !view.composing && allTocs(view.state.doc).length > 0) {
    update(view);
  }
}

export function tocUpdates(): Plugin {
  return new Plugin<Pending>({
    key,
    state: {
      init: () => ({ edited: false, edits: 0, now: false }),
      apply: (tr, value) => {
        const meta = tr.getMeta(key) as Meta | undefined;
        if (meta === "update") return { edited: true, edits: 0, now: false };
        if (meta === "pages") return { ...value, edits: value.edits + 1 };
        if (!tr.docChanged) return value;
        return { edited: true, edits: value.edits + 1, now: meta === "now" };
      },
    },
    view: (view) => {
      let timer = 0;
      const run = () => {
        // Changing the text around would break off an input method.
        if (view.composing) timer = window.setTimeout(run, DELAY);
        else if (allTocs(view.state.doc).length > 0) update(view);
      };
      return {
        update: (_, before) => {
          const [now, last] = [key.getState(view.state)!, key.getState(before)!];
          if (now === last) return;
          clearTimeout(timer);
          if (now.edits > 0) timer = window.setTimeout(run, now.now ? 0 : DELAY);
        },
        destroy: () => clearTimeout(timer),
      };
    },
  });
}

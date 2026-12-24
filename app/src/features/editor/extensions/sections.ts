import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { type EditorState, NodeSelection, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
import type { HeaderFooter, Section, SectionStart } from "../../../ipc/types";
import { findHeader } from "../../../shared/document/headers";
import {
  isSectionBreak, ownerOf, sectionAt, sectionSpots,
} from "../../../shared/document/sections";
import { canBreakSection } from "../../../shared/document/selection";
import { collapse, split } from "./inserts";
import { FRESH } from "./paragraph";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    sections: {
      /** Divides the section at the cursor. Both parts look the same at first. */
      insertSectionBreak: (start: SectionStart) => ReturnType;
      /** Joins the section with the next one, whose paper then counts for both. */
      removeSectionBreak: () => ReturnType;
    };
  }
}

/** Changes the section that ends with a break at `pos`, or the last one. */
function setSection(tr: Transaction, pos: number | null, { page, headers }: Section) {
  if (pos !== null) tr.setNodeAttribute(pos, "section", { page, headers });
  else tr.setDocAttribute("page", page).setDocAttribute("headers", headers);
}

/** What a section shows because of those from `first` on that are about to go. */
function inherited(sections: Section[], first: number, index: number): HeaderFooter[] {
  const found: HeaderFooter[] = [];
  for (const region of ["header", "footer"] as const) {
    for (const pages of ["default", "first", "even"] as const) {
      const owner = ownerOf(sections, index, region, pages);
      if (owner === null || owner < first || owner === index) continue;
      found.push(findHeader(sections[owner].headers, region, pages)!);
    }
  }
  return found;
}

/**
 * What the next section takes over from those that were deleted: the headers it showed,
 * and where the first of them started, as the break above that one is still the same.
 */
function handOver(tr: Transaction, before: EditorState, changes: Mapping) {
  const old = sectionSpots(before.doc);
  let first: number | null = null;
  old.forEach(({ pos }, i) => {
    const place = pos === null ? null : changes.mapResult(pos, 1);
    if (place?.deletedAfter) {
      first ??= i;
      return;
    }
    if (first === null) return;
    const more = inherited(old, first, i);
    const { start } = old[first].page;
    first = null;
    const now = sectionSpots(tr.doc).find((s) => s.pos === (place?.pos ?? null));
    if (!now || (more.length === 0 && now.page.start === start)) return;
    const { start: _, ...rest } = now.page;
    setSection(tr, now.pos, {
      page: { ...rest, ...(start && { start }) },
      headers: [...now.headers, ...more],
    });
  });
}

/** Breaks are only between paragraphs of the text, and never the last thing in it. */
function tidy(tr: Transaction) {
  const { paragraph } = tr.doc.type.schema.nodes;
  const nested: number[] = [];
  tr.doc.descendants((node, pos, parent) => {
    if (isSectionBreak(node) && parent !== tr.doc) nested.push(pos);
    return !node.isTextblock;
  });
  for (const pos of nested.reverse()) {
    const $pos = tr.doc.resolve(pos);
    if ($pos.parent.childCount > 1) tr.delete(pos, pos + 1);
    else tr.replaceWith(pos, pos + 1, paragraph.create());
  }
  const alone: number[] = [];
  tr.doc.forEach((node, pos, index) => {
    if (!isSectionBreak(node)) return;
    if (index === 0 || tr.doc.child(index - 1).type !== paragraph) alone.push(pos);
  });
  for (const pos of alone.reverse()) tr.insert(pos, paragraph.create(FRESH));
  if (isSectionBreak(tr.doc.lastChild!)) tr.insert(tr.doc.content.size, paragraph.create(FRESH));
}

/** The break right before or after the cursor. */
function breakBeside({ doc, selection }: EditorState, side: "before" | "after"): number | null {
  const { $from, empty } = selection;
  if (!empty || $from.depth !== 1) return null;
  const before = side === "before";
  if ($from.parentOffset !== (before ? 0 : $from.parent.content.size)) return null;
  const pos = before ? $from.before() - 1 : $from.after();
  const node = pos >= 0 ? doc.nodeAt(pos) : null;
  return node && isSectionBreak(node) ? pos : null;
}

/** A click on the mark of a break selects it. By its place, the text beside it is meant. */
function selectBreak(view: EditorView, event: MouseEvent): boolean {
  const mark = (event.target as Element).closest(".opaque-section");
  if (!mark || event.button !== 0 || !view.editable) return false;
  const { doc, tr } = view.state;
  const spot = sectionSpots(doc).find(({ pos }) => pos !== null && view.nodeDOM(pos) === mark);
  if (!spot) return false;
  event.preventDefault();
  view.dispatch(tr.setSelection(NodeSelection.create(doc, spot.pos!)));
  return true;
}

/** Parts of the document with paper, headers and footers of their own. */
export const Sections = Extension.create({
  name: "sections",
  // Before the keys that would select the break first.
  priority: 300,

  addCommands: () => ({
    insertSectionBreak:
      (start) =>
      ({ tr, state, dispatch }) => {
        if (!canBreakSection(state)) return false;
        if (!dispatch) return true;
        closeHistory(tr);
        const $at = collapse(tr, "start");
        const spots = sectionSpots(tr.doc);
        const { pos: end, page, headers } = spots[sectionAt(spots, $at.pos)];
        // The part below shows the headers of the one above. A first page of its own is
        // only wanted once, and page numbers go on.
        const { numberStart: _, ...rest } = page;
        setSection(tr, end, { page: { ...rest, titlePage: false, start }, headers: [] });

        const own = state.schema.nodes.opaqueBlock.create({ kind: "section", section: { page, headers } });
        const { pos, parentOffset } = $at;
        let at = $at.before();
        if (parentOffset > 0) {
          split(tr, $at);
          at = pos + 1;
        } else if (tr.doc.resolve(at).nodeBefore?.type.name !== "paragraph") {
          // What stands above cannot hold a break, so an empty line does.
          const line = state.schema.nodes.paragraph.create(FRESH);
          tr.insert(at, line);
          at += line.nodeSize;
        }
        tr.insert(at, own);
        tr.setSelection(TextSelection.create(tr.doc, at + 2)).scrollIntoView();
        return true;
      },
    removeSectionBreak:
      () =>
      ({ tr, dispatch }) => {
        const spots = sectionSpots(tr.doc);
        // A break that is selected is meant itself, and its section ends where it starts.
        const { pos } = spots[sectionAt(spots, tr.selection.from)];
        const before = spots[spots.length - 2]?.pos ?? null;
        // In the last section, the break above it is meant.
        const at = pos ?? before;
        if (at === null) return false;
        if (dispatch) {
          closeHistory(tr);
          tr.delete(at, at + 1);
        }
        return true;
      },
  }),

  addKeyboardShortcuts() {
    const remove = (side: "before" | "after") => () => {
      const pos = breakBeside(this.editor.state, side);
      if (pos === null) return false;
      return this.editor.commands.command(({ tr, dispatch }) => {
        if (dispatch) tr.delete(pos, pos + 1).scrollIntoView();
        return true;
      });
    };
    return { Backspace: remove("before"), Delete: remove("after") };
  },

  addProseMirrorPlugins: () => [
    new Plugin({
      props: { handleDOMEvents: { mousedown: selectBreak } },
      appendTransaction: (transactions, before, now) => {
        if (!transactions.some((tr) => tr.docChanged) || !now.doc.attrs.page) return null;
        // Undo brings everything back by itself.
        if (transactions.some((tr) => tr.getMeta("history$"))) return null;
        const { tr } = now;
        if (sectionSpots(before.doc).length > 1) {
          const changes = new Mapping();
          transactions.forEach((t) => changes.appendMapping(t.mapping));
          handOver(tr, before, changes);
        }
        tidy(tr);
        return tr.docChanged ? tr : null;
      },
    }),
  ],
});

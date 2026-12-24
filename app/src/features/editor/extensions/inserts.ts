import { Node } from "@tiptap/core";
import type { Node as PmNode, ResolvedPos } from "@tiptap/pm/model";
import { AllSelection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { canBreakPage } from "../../../shared/document/selection";
import { vi } from "../../../shared/i18n/vi";
import { FRESH, isHeading, LINE } from "./paragraph";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    inserts: {
      insertCharacter: (text: string) => ReturnType;
      /** Not in tables and headers, where Word cannot break a page either. */
      insertPageBreak: () => ReturnType;
      insertHorizontalLine: () => ReturnType;
    };
  }
}

/** Puts the cursor next to what is selected, so that nothing gets replaced. */
export function collapse(tr: Transaction, side: "start" | "end"): ResolvedPos {
  const { from, to } = tr.selection;
  const $at = side === "start" ? tr.doc.resolve(from) : tr.doc.resolve(to);
  const selection = TextSelection.near($at, side === "start" ? 1 : -1);
  tr.setSelection(TextSelection.create(tr.doc, selection.from === from ? from : selection.to));
  return tr.selection.$from;
}

/** Like `tr.split`, but text after a heading is normal again. */
export function split(tr: Transaction, { pos, parent, parentOffset }: ResolvedPos) {
  const fresh = parentOffset === parent.content.size && isHeading(parent);
  tr.split(pos, 1, fresh ? [{ type: parent.type, attrs: FRESH }] : undefined);
}

const cursorAt = (tr: Transaction, pos: number) =>
  tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView();

/** A page break, and the commands that insert things without settings. */
export const PageBreak = Node.create({
  name: "pageBreak",
  // Before line breaks, which also use `<br>` and Mod-Enter.
  priority: 200,
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  parseHTML: () => [
    { tag: "span[data-page-break]" },
    {
      tag: "br",
      getAttrs: (el) =>
        /page-break-before:\s*always/i.test(el.getAttribute("style") ?? "") ? null : false,
    },
  ],

  renderHTML: () => [
    "span",
    { "data-page-break": "", class: "page-break", contenteditable: "false" },
    ["span", { class: "page-break-label" }, `┄┄┄ ${vi.editor.pageBreak} ┄┄┄`],
  ],

  renderText: () => "\n",

  addCommands() {
    return {
      insertCharacter:
        (text) =>
        ({ tr, dispatch, state }) => {
          if (!dispatch) return true;
          const { selection } = tr;
          const replaces = selection instanceof TextSelection || selection instanceof AllSelection;
          if (!replaces) collapse(tr, "end");
          const marks = state.storedMarks;
          tr.replaceSelectionWith(state.schema.text(text, marks ?? undefined), !marks);
          // Symbols often come in rows, each formatted like the one before.
          if (marks) tr.setStoredMarks(marks);
          tr.scrollIntoView();
          return true;
        },
      insertPageBreak:
        () =>
        ({ tr, state, dispatch }) => {
          if (!canBreakPage(state)) return false;
          if (!dispatch) return true;
          const $at = collapse(tr, "start");
          const { pos } = $at;
          if ($at.parentOffset > 0) {
            split(tr, $at);
            tr.insert(pos, this.type.create());
            cursorAt(tr, pos + 3);
            return true;
          }
          // A paragraph of its own: a heading must not be left on the page before.
          const paragraph = state.schema.nodes.paragraph.create(FRESH, this.type.create());
          tr.insert($at.before(), paragraph);
          cursorAt(tr, pos + paragraph.nodeSize);
          return true;
        },
      insertHorizontalLine:
        () =>
        ({ tr, state, dispatch }) => {
          if (!dispatch) return true;
          const $at = collapse(tr, "end");
          const { pos, parent, parentOffset } = $at;
          const { paragraph } = state.schema.nodes;
          const line: PmNode = paragraph.create({ ...FRESH, borders: LINE });
          if (parentOffset === 0) {
            tr.insert($at.before(), line);
            cursorAt(tr, pos + line.nodeSize);
            return true;
          }
          const next = $at.node(-1).maybeChild($at.index(-1) + 1);
          const atEnd = parentOffset === parent.content.size;
          if (!atEnd || next?.type !== paragraph) split(tr, $at);
          tr.insert(pos + 1, line);
          cursorAt(tr, pos + 2 + line.nodeSize);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () => {
        this.editor.commands.insertPageBreak();
        return true;
      },
      // The first one takes the line away, the next one the paragraph.
      Backspace: () => {
        const { empty, $from } = this.editor.state.selection;
        const { parent } = $from;
        if (!empty || parent.content.size > 0 || !parent.attrs.borders) return false;
        return this.editor.commands.setParagraphProps({ borders: null });
      },
    };
  },
});

import { Node } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { currentToc, newCode, withLevels } from "../../../shared/document/toc";
import { linkAt } from "../../../shared/document/links";
import { vi } from "../../../shared/i18n/vi";
import { styleByName, useDocumentInfo } from "../../../shared/state/documentInfo";
import { FRESH } from "../extensions/paragraph";
import { follow } from "../extensions/link";
import { headingsFor } from "./headings";
import { fillTocs, tocUpdates, updateNow } from "./update";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    toc: {
      /** Puts a table of contents at the cursor. Fails when there are no headings. */
      insertToc: (levels: number) => ReturnType;
      setTocLevels: (levels: number) => ReturnType;
      /** Removes the table of contents together with its title. */
      removeToc: () => ReturnType;
    };
  }
}

/** The container of the ready-made ones in Word, which shows a button to update them. */
const CONTAINER =
  '<w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/>' +
  "<w:docPartUnique/></w:docPartObj></w:sdtPr>";

const titleStyle = () => styleByName(useDocumentInfo.getState().styles, "TOC Heading")?.id ?? null;

/** Makes room at the cursor. Returns where a block can go. */
function placeForBlock(tr: Transaction): number {
  const { $from } = tr.selection;
  const { parent, parentOffset } = $from;
  if (!parent.isTextblock) return $from.pos;
  // Word keeps invisible bookmarks at the ends of a heading.
  const isBlank = (from: number, to: number) => {
    let blank = true;
    parent.nodesBetween(from, to, (node) => {
      if (node.attrs.kind !== "marker") blank = false;
    });
    return blank;
  };
  if (isBlank(0, parentOffset)) return $from.before();
  if (isBlank(parentOffset, parent.content.size)) return $from.after();
  tr.split($from.pos);
  return $from.pos + 1;
}

/**
 * A table of contents: its lines are normal paragraphs, so they can be formatted, but what
 * they say always comes from the headings.
 */
export const Toc = Node.create({
  name: "toc",
  group: "block",
  content: "paragraph+",
  isolating: true,
  selectable: true,

  addAttributes: () => ({
    code: { default: newCode(3), rendered: false },
    sdt: { default: null, rendered: false },
  }),

  parseHTML() {
    return [
      {
        tag: "div[data-toc]",
        // Field codes and raw XML only from this document.
        getAttrs: (el) => {
          try {
            const { token, code, sdt } = JSON.parse(el.getAttribute("data-toc")!);
            return token === useDocumentInfo.getState().token ? { code, sdt } : false;
          } catch {
            return false;
          }
        },
      },
    ];
  },

  renderHTML({ node }) {
    const { token } = useDocumentInfo.getState();
    return ["div", { class: "toc", "data-toc": JSON.stringify({ ...node.attrs, token }) }, 0];
  },

  addCommands() {
    return {
      insertToc:
        (levels) =>
        ({ tr, state, dispatch }) => {
          const code = newCode(levels);
          if (currentToc(state) || headingsFor(tr.doc, code).length === 0) return false;
          if (!dispatch) return true;
          closeHistory(tr);
          const { paragraph } = state.schema.nodes;
          const pos = placeForBlock(tr);
          const title = paragraph.create(
            { ...FRESH, style: titleStyle() },
            state.schema.text(vi.toc.heading),
          );
          const toc = this.type.create({ code, sdt: CONTAINER }, paragraph.create());
          const nodes = [title, toc];
          // The cursor needs a line behind it.
          if (!tr.doc.resolve(pos).nodeAfter) nodes.push(paragraph.create(FRESH));
          tr.insert(pos, nodes);
          fillTocs(tr, null);
          const inserted = currentToc({ doc: tr.doc, selection: tr.selection })!;
          const end = inserted.pos + inserted.node.nodeSize;
          tr.setSelection(TextSelection.near(tr.doc.resolve(end)));
          updateNow(tr);
          return true;
        },
      setTocLevels:
        (levels) =>
        ({ tr, state, dispatch }) => {
          const toc = currentToc(state);
          if (!toc) return false;
          if (!dispatch) return true;
          closeHistory(tr);
          tr.setNodeAttribute(toc.pos, "code", withLevels(toc.node.attrs.code, levels));
          updateNow(tr);
          return true;
        },
      removeToc:
        () =>
        ({ tr, state, dispatch }) => {
          const toc = currentToc(state);
          if (!toc) return false;
          if (!dispatch) return true;
          closeHistory(tr);
          const $pos = tr.doc.resolve(toc.pos);
          const title = $pos.nodeBefore;
          const hasTitle = title?.type.name === "paragraph" && title.attrs.style === titleStyle();
          const from = toc.pos - (hasTitle && title.attrs.style ? title.nodeSize : 0);
          const to = toc.pos + toc.node.nodeSize;
          const isAll = $pos.parent.content.size === to - from;
          if (isAll) tr.replaceWith(from, to, state.schema.nodes.paragraph.create());
          else tr.delete(from, to);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Lines typed here would not stay. At the end it leads out, as for other blocks.
      Enter: () => {
        const { state } = this.editor;
        const { $from, $to } = state.selection;
        if ($from.depth < 1 || $from.node(-1)?.type !== this.type) return false;
        const after = $from.after(-1);
        const atEnd = $to.pos === after - 2;
        if (!atEnd) return true;
        return this.editor.commands.command(({ tr }) => {
          tr.insert(after, state.schema.nodes.paragraph.create(FRESH));
          tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
          return true;
        });
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      tocUpdates(),
      new Plugin({
        props: {
          handleClick: (view, pos, event) => {
            if (event.button !== 0 || event.shiftKey || event.altKey) return false;
            const $pos = view.state.doc.resolve(pos);
            if ($pos.depth < 2 || $pos.node(-1).type !== this.type) return false;
            if (!(event.target as Element).closest("a")) return false;
            const link = linkAt(view.state, pos)?.link;
            if (!link) return false;
            follow(view, link);
            return true;
          },
        },
      }),
    ];
  },
});

import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { AllSelection, Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { ListRef, NumberingLevel } from "../../../ipc/types";
import { effectiveList, listLevel } from "../../../shared/document/currentFormat";
import { selectedNodes } from "../../../shared/document/selection";
import { INDENT_STEP, twipsToPx } from "../../../shared/document/units";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { cssText, markCss, paragraphCss } from "../cssProps";
import { ListCounter } from "../listMarkers";
import { updateParagraphs } from "./paragraph";

export type ListKind = "bullet" | "decimal";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    lists: {
      toggleDocList: (kind: ListKind) => ReturnType;
      /** Moves list items a level deeper (1) or up (-1), and indents other paragraphs. */
      changeIndent: (direction: 1 | -1) => ReturnType;
    };
  }
}

const MAX_LEVEL = 8;
const BULLETS = ["•", "○", "▪"];
const NUMBERS = [
  { format: "decimal", suffix: "." },
  { format: "lowerLetter", suffix: ")" },
  { format: "lowerRoman", suffix: "." },
];

export function newListLevels(kind: ListKind): NumberingLevel[] {
  return Array.from({ length: MAX_LEVEL + 1 }, (_, i) => ({
    format: kind === "bullet" ? "bullet" : NUMBERS[i % 3].format,
    text: kind === "bullet" ? BULLETS[i % 3] : `%${i + 1}${NUMBERS[i % 3].suffix}`,
    start: 1,
    indentLeft: INDENT_STEP * (i + 1),
    indentFirst: -INDENT_STEP / 2,
  }));
}

export const createList = (kind: ListKind) =>
  useDocumentInfo
    .getState()
    .addNumbering({ restart: false, added: true, levels: newListLevels(kind) });

const isKind = (list: ListRef | null, kind: ListKind) =>
  list !== null && (listLevel(list)?.format === "bullet") === (kind === "bullet");

function markerDecorations(doc: Node): DecorationSet {
  const counter = new ListCounter(useDocumentInfo.getState().numbering);
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "paragraph") return true;
    const list = effectiveList(node);
    const marker = list && counter.next(list.numId, list.level);
    if (!marker) return false;
    // Indents come from the list level unless the paragraph sets its own.
    const left = node.attrs.indentLeft ?? marker.level.indentLeft;
    const first = node.attrs.indentFirst ?? marker.level.indentFirst;
    const css = paragraphCss({ indentLeft: left, indentFirst: first });
    css["--marker-indent"] = `${twipsToPx(first)}px`;
    css["--marker-width"] = `${twipsToPx(Math.max(0, -first))}px`;
    for (const [name, value] of Object.entries(markCss(node.attrs.mark ?? {}))) {
      css[`--marker-${name}`] = value;
    }
    decorations.push(
      Decoration.node(pos, pos + node.nodeSize, {
        "data-marker": marker.text,
        style: cssText(css),
      }),
    );
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

/** Lists are paragraph attributes, as in .docx. Markers are drawn as decorations. */
export const Lists = Extension.create({
  name: "lists",
  priority: 1100,

  addCommands() {
    return {
      toggleDocList:
        (kind) =>
        ({ tr, dispatch }) => {
          const selected: Node[] = [];
          const { $from } = tr.selection;
          selectedNodes(tr.doc, tr.selection, (node) => {
            if (node.type.name === "paragraph") selected.push(node);
            return node.type.name !== "paragraph";
          });
          if (selected.length === 0) return false;
          if (!dispatch) return true;

          const indents = { indentLeft: null, indentFirst: null };
          if (selected.every((node) => isKind(effectiveList(node), kind))) {
            return updateParagraphs(tr, (attrs) => {
              // numId 0 switches off a list that the paragraph style brings along.
              const byStyle = !attrs.list;
              return { ...indents, list: byStyle ? { numId: 0, level: 0 } : null };
            });
          }
          // The paragraph above, inside the same cell when in a table.
          const container = $from.node($from.parent.isTextblock ? -1 : undefined);
          const index = $from.index($from.parent.isTextblock ? -1 : undefined);
          const before = index > 0 ? container.child(index - 1) : null;
          const previous =
            before?.type.name === "paragraph" ? effectiveList(before) : null;
          const numId =
            previous && isKind(previous, kind) ? previous.numId : createList(kind);
          return updateParagraphs(tr, (attrs) => ({
            ...indents,
            list: { numId, level: attrs.list?.numId ? attrs.list.level : 0 },
          }));
        },

      changeIndent:
        (direction) =>
        ({ tr }) =>
          updateParagraphs(tr, (attrs, pos) => {
            const list = effectiveList(tr.doc.nodeAt(pos)!);
            if (list) {
              const level = Math.min(MAX_LEVEL, Math.max(0, list.level + direction));
              return { list: { ...list, level }, indentLeft: null, indentFirst: null };
            }
            const left = (attrs.indentLeft ?? 0) + direction * INDENT_STEP;
            return { indentLeft: left > 0 ? left : null };
          }),
    };
  },

  addKeyboardShortcuts() {
    const { editor } = this;
    /** The list paragraph holding the cursor, if the cursor is at its start. */
    const atStart = () => {
      const { $from, empty } = editor.state.selection;
      if (!empty || $from.parentOffset > 0 || editor.view.composing) return null;
      return $from.parent.type.name === "paragraph" ? $from.parent : null;
    };
    const removeList = (node: Node) =>
      editor.commands.setParagraphProps({
        list: node.attrs.list ? null : { numId: 0, level: 0 },
      });
    const spansParagraphs = () => {
      const { $from, $to } = editor.state.selection;
      // With everything selected, both ends are in the document itself.
      return !$from.parent.isTextblock || !$from.sameParent($to);
    };
    return {
      Tab: () => {
        const node = atStart();
        if (spansParagraphs() || (node && effectiveList(node))) {
          return editor.commands.changeIndent(1);
        }
        return editor.commands.insertContent("\t");
      },
      "Shift-Tab": () => editor.commands.changeIndent(-1),
      Enter: () => {
        if (editor.state.selection instanceof AllSelection) {
          return editor.commands.deleteSelection();
        }
        const node = atStart();
        const list = node && node.content.size === 0 ? effectiveList(node) : null;
        if (!node || !list) return false;
        return list.level > 0 ? editor.commands.changeIndent(-1) : removeList(node);
      },
      Backspace: () => {
        const node = atStart();
        return node && effectiveList(node) ? removeList(node) : false;
      },
    };
  },

  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>("listMarkers");
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, state) => markerDecorations(state.doc),
          apply: (tr, old) => (tr.docChanged ? markerDecorations(tr.doc) : old),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});

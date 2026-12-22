import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { paragraphStyle, useDocumentInfo } from "../../../shared/state/documentInfo";

const key = new PluginKey<DecorationSet>("paragraphBorders");

/** What has to be equal for two paragraphs to share one box. Null without borders. */
function boxOf(node: Node): string | null {
  if (node.type.name !== "paragraph") return null;
  const style = paragraphStyle(useDocumentInfo.getState().styles, node.attrs.style)?.paragraph;
  const borders = node.attrs.borders ?? style?.borders;
  if (!borders) return null;
  const left = node.attrs.indentLeft ?? style?.indentLeft ?? 0;
  const right = node.attrs.indentRight ?? style?.indentRight ?? 0;
  return JSON.stringify([borders, left, right]);
}

function joined(doc: Node): DecorationSet {
  const found: Decoration[] = [];
  const visit = (parent: Node, start: number) => {
    let before: { box: string | null; from: number; to: number } | null = null;
    parent.forEach((node, offset) => {
      const from = start + offset;
      const now = { box: boxOf(node), from, to: from + node.nodeSize };
      if (now.box !== null && before?.box === now.box) {
        found.push(Decoration.node(before.from, before.to, { class: "joins-next" }));
        found.push(Decoration.node(now.from, now.to, { class: "joins-previous" }));
      }
      before = now;
      if (!node.isTextblock && !node.isLeaf) visit(node, from + 1);
    });
  };
  visit(doc, 0);
  return DecorationSet.create(doc, found);
}

/** As in Word, neighbors with the same borders stand in one box instead of several. */
export const JoinedBorders = Extension.create({
  name: "joinedBorders",

  addProseMirrorPlugins: () => [
    new Plugin({
      key,
      state: {
        init: (_, { doc }) => joined(doc),
        apply: (tr, value) => (tr.docChanged ? joined(tr.doc) : value),
      },
      props: { decorations: (state) => key.getState(state) },
    }),
  ],
});

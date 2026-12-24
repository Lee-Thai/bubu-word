import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { ParagraphProps } from "../../../ipc/types";
import { isSectionBreak } from "../../../shared/document/sections";
import { twipsToPx } from "../../../shared/document/units";
import { paragraphStyle, useDocumentInfo } from "../../../shared/state/documentInfo";

const key = new PluginKey<DecorationSet>("sharedSpacing");

interface Spacing {
  style: string | undefined;
  before: number;
  after: number;
  contextual: boolean;
}

/** Looks up the spacing of paragraphs, where `table` is the style of the table around them. */
function spacingReader() {
  const { styles, tableStyles } = useDocumentInfo.getState();
  const known = new Map<string | null, ReturnType<typeof paragraphStyle>>();
  return (node: Node, table: string | null): Spacing => {
    const id: string | null = node.attrs.style;
    if (!known.has(id)) known.set(id, paragraphStyle(styles, id));
    const style = known.get(id);
    // As in `styleSheet.ts`, a table style only reaches paragraphs without a style.
    const around = id ? undefined : tableStyles.find((s) => s.id === table)?.paragraph;
    const get = <K extends keyof ParagraphProps>(name: K): ParagraphProps[K] =>
      node.attrs[name] ?? around?.[name] ?? style?.paragraph[name];
    return {
      style: style?.id,
      before: get("spaceBefore") ?? 0,
      after: get("spaceAfter") ?? 0,
      contextual: get("contextualSpacing") ?? false,
    };
  };
}

const changed = (from: number, to: number, side: "before" | "after", twips: number) =>
  Decoration.node(from, to, {
    class: `spacing-${side}`,
    style: `--${side}: ${twipsToPx(twips)}px`,
  });

function shared(doc: Node): DecorationSet {
  const { spacingAdded } = useDocumentInfo.getState();
  const read = spacingReader();
  const found: Decoration[] = [];
  let last: (Spacing & { from: number; to: number }) | null = null;
  const visit = (parent: Node, start: number, table: string | null) => {
    parent.forEach((node, offset) => {
      const from = start + offset;
      if (node.type.name === "toc") {
        // Its lines are neighbors of the paragraphs around it.
        visit(node, from + 1, table);
        return;
      }
      // A break takes no room, not even the space above that is not needed below it.
      if (isSectionBreak(node)) return;
      if (node.type.name !== "paragraph") {
        last = null;
        if (node.isLeaf) return;
        visit(node, from + 1, node.type.name === "table" ? (node.attrs.style ?? table) : table);
        last = null;
        return;
      }
      const now = { ...read(node, table), from, to: from + node.nodeSize };
      if (last) {
        const same = last.style === now.style;
        if (same && last.contextual && last.after) {
          found.push(changed(last.from, last.to, "after", 0));
        }
        let before = now.before;
        // Word compares with the full spacing above, even when that one is not shown.
        if (same && now.contextual) before = 0;
        else if (!spacingAdded) before = Math.max(0, now.before - last.after);
        if (before !== now.before) found.push(changed(now.from, now.to, "before", before));
      }
      last = now;
    });
  };
  visit(doc, 0, null);
  return DecorationSet.create(doc, found);
}

/** Whether all changes are inside of one line of text, as for nearly every typed letter. */
export function onlyTyped(tr: Transaction): boolean {
  if (tr.steps.length !== 1) return false;
  let ranges = 0;
  let inside = true;
  tr.mapping.maps[0].forEach((from, to, newFrom, newTo) => {
    ranges++;
    const [$from, $newFrom] = [tr.before.resolve(from), tr.doc.resolve(newFrom)];
    inside &&=
      $from.parent.isTextblock &&
      $from.sameParent(tr.before.resolve(to)) &&
      $newFrom.sameParent(tr.doc.resolve(newTo)) &&
      $from.parent.sameMarkup($newFrom.parent);
  });
  return ranges > 0 && inside;
}

/** As in Word, the larger spacing of two paragraphs counts, not both. */
export const SharedSpacing = Extension.create({
  name: "sharedSpacing",

  addProseMirrorPlugins: () => [
    new Plugin({
      key,
      state: {
        init: (_, { doc }) => shared(doc),
        apply: (tr, value) => {
          if (!tr.docChanged) return value;
          // Computing everything again would slow down typing in long documents.
          return onlyTyped(tr) ? value.map(tr.mapping, tr.doc) : shared(tr.doc);
        },
      },
      props: { decorations: (state) => key.getState(state) },
    }),
  ],
});

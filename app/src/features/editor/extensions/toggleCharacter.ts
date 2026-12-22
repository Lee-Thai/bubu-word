import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { inheritedRun, type Toggle } from "../../../shared/document/currentFormat";
import { selectedNodes } from "../../../shared/document/selection";
import { updateParagraphMarks } from "./paragraphMark";

/**
 * Switches bold, italic or strike on or off for all selected text. The styles in a
 * selection may differ, so each piece of text is compared with its own.
 */
export function setCharacter(tr: Transaction, kind: Toggle, on: boolean) {
  const { runStyle, [kind]: mark } = tr.doc.type.schema.marks;
  const isInherited = (paragraph: Node, marks: Node["marks"]) =>
    inheritedRun(paragraph.attrs.style, marks)[kind] === true;

  selectedNodes(tr.doc, tr.selection, (paragraph, pos, { from, to }) => {
    if (paragraph.type.name !== "paragraph") return true;
    paragraph.forEach((node, offset) => {
      const start = Math.max(from, pos + 1 + offset);
      const end = Math.min(to, pos + 1 + offset + node.nodeSize);
      if (start >= end) return;
      const inherited = isInherited(paragraph, node.marks);
      if (on && !inherited) tr.addMark(start, end, mark.create());
      else tr.removeMark(start, end, mark);

      const old = node.marks.find((m) => m.type === runStyle);
      const off = ((old?.attrs.off ?? []) as Toggle[]).filter((k) => k !== kind);
      if (!on && inherited) off.push(kind);
      const attrs = { ...old?.attrs, off: off.length ? off : null };
      if (Object.values(attrs).some((v) => v != null)) {
        tr.addMark(start, end, runStyle.create(attrs));
      } else if (old) tr.removeMark(start, end, runStyle);
    });
    return false;
  });
  updateParagraphMarks(tr, (paragraph) => {
    const inherited = isInherited(paragraph, []);
    return { [kind]: on === inherited ? null : on };
  });
}

import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { RunProps } from "../../../ipc/types";

const MARKS = ["bold", "italic", "strike", "underline"] as const;
const VALUES = ["font", "fontAsian", "size", "color"] as const;

/**
 * Word drops direct formatting that covers more than half of a paragraph when a
 * paragraph style is applied. Otherwise a heading would keep the size of the old text.
 * Returns the formatting that remains on the paragraph mark.
 */
export function dropDirectFormatting(tr: Transaction, node: Node, pos: number): RunProps | null {
  const covered: Record<string, number> = {};
  let length = 0;
  node.forEach((child) => {
    if (!child.isText) return;
    length += child.nodeSize;
    for (const mark of child.marks) {
      const names =
        mark.type.name === "runStyle"
          ? VALUES.filter((name) => mark.attrs[name] !== null)
          : [mark.type.name];
      for (const name of names) covered[name] = (covered[name] ?? 0) + child.nodeSize;
    }
  });
  const dropped = (name: string) => length === 0 || (covered[name] ?? 0) > length / 2;

  const start = pos + 1;
  const end = start + node.content.size;
  for (const name of MARKS) {
    if (length > 0 && dropped(name)) tr.removeMark(start, end, tr.doc.type.schema.marks[name]);
  }
  node.forEach((child, offset) => {
    const mark = child.marks.find((m) => m.type.name === "runStyle");
    if (!mark) return;
    const attrs = { ...mark.attrs };
    for (const name of VALUES) if (dropped(name)) attrs[name] = null;
    const [from, to] = [start + offset, start + offset + child.nodeSize];
    if (Object.values(attrs).every((v) => v === null)) tr.removeMark(from, to, mark.type);
    else tr.addMark(from, to, mark.type.create(attrs));
  });

  const rest = { ...(node.attrs.mark as RunProps | null) };
  for (const name of [...MARKS, ...VALUES]) if (dropped(name)) delete rest[name];
  return Object.keys(rest).length > 0 ? rest : null;
}

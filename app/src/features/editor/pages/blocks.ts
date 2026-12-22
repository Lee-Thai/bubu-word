import type { Node } from "@tiptap/pm/model";

/** A node and its place in the document. */
export interface Spot {
  pos: number;
  node: Node;
}

/** The blocks in a document or a cell that take room, with the lines of tables of contents. */
export function blocksIn(parent: Node, start: number): Spot[] {
  const found: Spot[] = [];
  parent.forEach((node, offset) => {
    const pos = start + offset;
    if (node.type.name === "toc") found.push(...blocksIn(node, pos + 1));
    // Only marks a place.
    else if (node.attrs.kind !== "section") found.push({ node, pos });
  });
  return found;
}

/** The cell with an index among those that start in a row of a table. */
export function cellIn({ node, pos }: Spot, row: number, index: number): Spot {
  let at = pos + 1;
  for (let i = 0; i < row; i++) at += node.child(i).nodeSize;
  at++;
  for (let i = 0; i < index; i++) at += node.child(row).child(i).nodeSize;
  return { node: node.child(row).child(index), pos: at };
}

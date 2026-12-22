import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";

/** Levels a new table of contents has, as in Word, and the most the ribbon offers. */
export const DEFAULT_LEVELS = 3;
export const MAX_LEVELS = 6;

/** Splits a field code at spaces, outside of quotes. */
export function codeWords(code: string): string[] {
  const words = code.match(/(?:[^\s"]|"[^"]*"?)+/g) ?? [];
  return words.map((word) => word.replaceAll('"', ""));
}

/** What follows a switch of the code. Null when it is not there at all. */
export function switchValue(code: string, name: string): string | null {
  const words = codeWords(code);
  const at = words.findIndex((word) => word.toLowerCase() === name);
  if (at < 0) return null;
  const next = words[at + 1] ?? "";
  return next.startsWith("\\") ? "" : next;
}

/** First and last level of the headings in a table of contents. */
export function levelsOf(code: string): [number, number] {
  const range = /^(\d)-(\d)$/.exec(switchValue(code, "\\o") ?? "");
  return range ? [Number(range[1]), Number(range[2])] : [1, 9];
}

export const newCode = (levels: number) => ` TOC \\o "1-${levels}" \\h \\z \\u `;

/** The same code for another number of levels. */
export function withLevels(code: string, levels: number): string {
  const range = `\\o "1-${levels}"`;
  if (/\\o\b/i.test(code)) return code.replace(/\\o(\s+"?\d-\d"?)?/i, () => range);
  return code.replace(/TOC/i, (name) => `${name} ${range}`);
}

export interface TocPlace {
  node: Node;
  pos: number;
}

export function allTocs(doc: Node): TocPlace[] {
  const found: TocPlace[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "toc") found.push({ node, pos });
    return !node.isTextblock && node.type.name !== "toc";
  });
  return found;
}

/** The table of contents the tools work on: the one at the cursor, or else the first. */
export function currentToc({ doc, selection }: Pick<EditorState, "doc" | "selection">): TocPlace | null {
  const tocs = allTocs(doc);
  const { from } = selection;
  return tocs.find(({ node, pos }) => from >= pos && from < pos + node.nodeSize) ?? tocs[0] ?? null;
}

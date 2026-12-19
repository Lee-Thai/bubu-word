import type { Node } from "@tiptap/pm/model";

/** Counts words the way Word does: groups of characters between white space. */
export function countText(doc: Node): { words: number; characters: number } {
  const text = doc.textBetween(0, doc.content.size, "\n", (leaf) =>
    leaf.type.name === "hardBreak" || leaf.type.name === "pageBreak" ? "\n" : (leaf.attrs.text ?? ""),
  );
  return {
    words: text.match(/\S+/g)?.length ?? 0,
    // Counts é as one character even when it is stored as e plus an accent.
    characters: Array.from(text.normalize("NFC").replace(/\n/g, "")).length,
  };
}

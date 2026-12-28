import type { Node } from "@tiptap/pm/model";
import { SYLLABLE } from "../../shared/document/hangul";

/** What becomes one character when it is normalized. */
const CLUSTER = new RegExp(`${SYLLABLE}|\\P{M}\\p{M}*|\\p{M}+`, "gsu");

export interface Match {
  from: number;
  to: number;
}

/** Text prepared for searching, with the document position of every character. */
interface Indexed {
  text: string;
  starts: number[];
  ends: number[];
}

/**
 * Normalizes text so that `ế` matches whether it is stored as one character or as
 * several. Files from macOS and some PDF tools use the second form.
 */
function index(source: string, start: number, matchCase: boolean): Indexed {
  const out: Indexed = { text: "", starts: [], ends: [] };
  for (const { 0: cluster, index: at } of source.matchAll(CLUSTER)) {
    const normal = cluster.normalize("NFC");
    for (const char of matchCase ? normal : normal.toLowerCase()) {
      for (let i = 0; i < char.length; i++) {
        out.starts.push(start + at);
        out.ends.push(start + at + cluster.length);
      }
      out.text += char;
    }
  }
  return out;
}

/** Finds `query` inside paragraphs, also across changes in formatting. */
export function findMatches(doc: Node, query: string, matchCase: boolean): Match[] {
  const wanted = matchCase ? query.normalize("NFC") : query.normalize("NFC").toLowerCase();
  const matches: Match[] = [];
  if (!wanted) return matches;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Other inline nodes take one position, so one placeholder keeps positions right.
    const source = node.textBetween(0, node.content.size, "", "\ufffc");
    const { text, starts, ends } = index(source, pos + 1, matchCase);
    let at = text.indexOf(wanted);
    while (at >= 0) {
      matches.push({ from: starts[at], to: ends[at + wanted.length - 1] });
      at = text.indexOf(wanted, at + wanted.length);
    }
    return false;
  });
  return matches;
}

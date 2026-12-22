import type { Node } from "@tiptap/pm/model";
import type { DocxStyle } from "../../../ipc/types";
import { effectiveList } from "../../../shared/document/currentFormat";
import { levelsOf, switchValue } from "../../../shared/document/toc";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { ListCounter } from "../listMarkers";

export interface Heading {
  pos: number;
  node: Node;
  /** From 1 on. */
  level: number;
  /** In one line, with its number in front. */
  text: string;
}

const outlineLevel = (extra: string[] | null | undefined) => {
  const value = /<w:outlineLvl w:val="(\d)"/.exec(extra?.join("") ?? "")?.[1];
  return value === undefined || value === "9" ? null : Number(value) + 1;
};

/** Reads the levels of styles and paragraphs that a field code asks for. */
function levelReader(code: string) {
  const { styles } = useDocumentInfo.getState();
  const [first, last] = levelsOf(code);
  // Other styles, as pairs of name and level.
  const own = new Map<string, number>();
  const pairs = (switchValue(code, "\\t") ?? "").split(/[,;]/);
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    own.set(pairs[i].trim().toLowerCase(), Number(pairs[i + 1]));
  }
  const byOutline = switchValue(code, "\\u") !== null;
  // With other styles only, headings do not count.
  const byName = switchValue(code, "\\o") !== null || own.size === 0;

  const ofStyle = (style: DocxStyle): number | null => {
    const name = style.name.toLowerCase();
    if (own.has(name)) return own.get(name)!;
    const heading = byName ? /^heading (\d)$/.exec(name)?.[1] : undefined;
    const level = heading ? Number(heading) : byOutline ? outlineLevel(style.paragraph.extra) : null;
    return level !== null && level >= first && level <= last ? level : null;
  };
  const known = new Map(styles.map((style) => [style.id, ofStyle(style)]));
  return ({ attrs }: Node): number | null => {
    const direct = byOutline ? outlineLevel(attrs.extra) : null;
    if (direct !== null && direct >= first && direct <= last) return direct;
    return attrs.style ? (known.get(attrs.style) ?? null) : null;
  };
}

function textOf(node: Node): string {
  let text = "";
  node.forEach((child) => {
    if (child.isText) text += child.text;
    else if (child.type.name === "hardBreak" || child.type.name === "pageBreak") text += " ";
    else if (child.attrs.kind !== "note") text += child.attrs.text ?? "";
  });
  return text.replace(/\s+/g, " ").trim();
}

/** The headings that belong into a table of contents with this field code. */
export function headingsFor(doc: Node, code: string): Heading[] {
  const levelOf = levelReader(code);
  const counter = new ListCounter(useDocumentInfo.getState().numbering);
  const found: Heading[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "toc") return false;
    if (node.type.name !== "paragraph") return true;
    // Every list item counts, whether it is a heading or not.
    const list = effectiveList(node);
    const marker = list && counter.next(list.numId, list.level);
    const level = levelOf(node);
    const text = level === null ? "" : textOf(node);
    if (level === null || !text) return false;
    const number = marker && marker.level.format !== "bullet" ? `${marker.text} ` : "";
    found.push({ pos, node, level, text: number + text });
    return false;
  });
  return found;
}

/** The bookmark of a heading that Word made for its tables of contents. */
export function ownBookmark(node: Node): string | null {
  let name: string | null = null;
  node.forEach(({ attrs }) => {
    if (attrs.kind === "marker") name ??= / w:name="(_Toc[^"]+)"/.exec(attrs.xml)?.[1] ?? null;
  });
  return name ?? node.attrs.bookmark;
}

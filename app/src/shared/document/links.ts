import type { Mark } from "@tiptap/pm/model";
import { TextSelection, type EditorState } from "@tiptap/pm/state";
import type { DocxLink } from "../../ipc/types";
import { useDocumentInfo } from "../state/documentInfo";
import { selectedNodes } from "./selection";

/** Attributes of the link mark. The character style belongs to the link and goes with it. */
export type LinkAttrs = { [K in keyof DocxLink]-?: DocxLink[K] | null } & {
  charStyle: string | null;
};

/** Where a link is, or would be put. */
export interface LinkTarget {
  from: number;
  to: number;
  /** Null when there is more than the text of one paragraph, which cannot be typed anew. */
  text: string | null;
  link: LinkAttrs | null;
}

export const linkStyleId = () =>
  useDocumentInfo
    .getState()
    .styles.find((s) => s.kind === "character" && s.name.toLowerCase() === "hyperlink")?.id ?? null;

const linkOf = (marks: readonly Mark[] | undefined) =>
  (marks?.find((m) => m.type.name === "link")?.attrs as LinkAttrs | undefined) ?? null;

/** Parts of a link can look different, so the style does not count. */
const sameLink = (a: LinkAttrs, b: LinkAttrs | null) =>
  b !== null &&
  a.url === b.url &&
  a.anchor === b.anchor &&
  a.tooltip === b.tooltip &&
  JSON.stringify(a.extra) === JSON.stringify(b.extra);

/** The whole link at a position, also right before and after it. */
export function linkAt(state: EditorState, pos: number): LinkTarget | null {
  const $pos = state.doc.resolve(pos);
  const { parent } = $pos;
  if (!parent.isTextblock) return null;
  const link = linkOf($pos.nodeAfter?.marks) ?? linkOf($pos.nodeBefore?.marks);
  if (!link) return null;
  let first = $pos.index();
  if (!sameLink(link, linkOf($pos.nodeAfter?.marks))) first--;
  let last = first;
  const matches = (i: number) =>
    i >= 0 && i < parent.childCount && sameLink(link, linkOf(parent.child(i).marks));
  while (matches(first - 1)) first--;
  while (matches(last + 1)) last++;
  let from = $pos.start();
  for (let i = 0; i < first; i++) from += parent.child(i).nodeSize;
  let to = from;
  let plain = true;
  for (let i = first; i <= last; i++) {
    to += parent.child(i).nodeSize;
    plain &&= parent.child(i).isText;
  }
  return { from, to, text: plain ? state.doc.textBetween(from, to) : null, link };
}

/** What the link dialog works on. Null when nothing selected can be a link. */
export function linkTarget(state: EditorState): LinkTarget | null {
  const { selection, doc } = state;
  const { from, to, empty, $from, $to } = selection;
  if (empty) return linkAt(state, from) ?? { from, to, text: "", link: null };
  const around = linkAt(state, from);
  if (around && around.from <= from && around.to >= to) return around;

  let found = false;
  let link: LinkAttrs | null = null;
  let plain = selection instanceof TextSelection && $from.sameParent($to);
  selectedNodes(doc, selection, (node) => {
    if (node.isText) {
      found = true;
      link ??= linkOf(node.marks);
    } else if (node.isInline) plain = false;
    return true;
  });
  return found ? { from, to, text: plain ? doc.textBetween(from, to) : null, link } : null;
}

const SCHEME = /^(https?|mailto|tel|ftp):\S+$/i;
const EMAIL = /^[^\s@/:?]+@[^\s@/:?]+\.[^\s@/:?]+$/;
const DOMAIN = /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(:\d+)?([/?#]\S*)?$/u;

function isUrl(address: string) {
  try {
    return Boolean(new URL(address));
  } catch {
    return false;
  }
}

/** Reads a typed address. `#name` is a place in the document. Null when it is none. */
export function parseAddress(input: string): Pick<DocxLink, "url" | "anchor"> | null {
  const text = input.trim();
  if (/^#\S+$/.test(text)) return { anchor: text.slice(1) };
  // Addresses copied from elsewhere may have spaces in the path.
  const address = /^https?:/i.test(text) ? text.replace(/ /g, "%20") : text;
  if (SCHEME.test(address)) {
    const valid = !/^(https?|ftp):/i.test(address) || isUrl(address);
    return valid ? { url: address } : null;
  }
  if (EMAIL.test(text)) return { url: `mailto:${text}` };
  return DOMAIN.test(text) ? { url: `https://${text}` } : null;
}

/** An address as the dialog shows it. */
export const formatAddress = ({ url, anchor }: Pick<LinkAttrs, "url" | "anchor">) =>
  `${url?.replace(/^mailto:/i, "") ?? ""}${anchor ? `#${anchor}` : ""}`;

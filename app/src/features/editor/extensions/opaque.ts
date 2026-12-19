import { Node } from "@tiptap/core";
import { vi } from "../../../shared/i18n/vi";
import { useDocumentInfo } from "../../../shared/state/documentInfo";

/** Raw XML is accepted from the clipboard only when it came from this document. */
const ownOnly = (el: HTMLElement | string) =>
  (el as HTMLElement).getAttribute("data-token") === useDocumentInfo.getState().token
    ? null
    : false;

const json = (name: string, fallback: unknown) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => JSON.parse(el.getAttribute(`data-${name}`) ?? "null"),
  renderHTML: (attrs: Record<string, unknown>) => ({
    [`data-${name}`]: JSON.stringify(attrs[name]),
  }),
});

/** A table or other block the editor shows but cannot change yet. */
export const OpaqueBlock = Node.create({
  name: "opaqueBlock",
  group: "block",
  atom: true,
  selectable: true,

  addAttributes() {
    return { kind: json("kind", "other"), xml: json("xml", ""), preview: json("preview", []) };
  },

  parseHTML: () => [{ tag: "div[data-opaque]", getAttrs: ownOnly }],

  renderHTML({ node, HTMLAttributes }) {
    const { kind, preview } = node.attrs as { kind: string; preview: string[][] };
    const attrs = {
      ...HTMLAttributes,
      "data-opaque": "",
      "data-token": useDocumentInfo.getState().token,
      class: `opaque-block opaque-${kind}`,
    };
    if (kind === "section") return ["div", attrs, vi.editor.sectionBreak];
    if (kind === "marker") return ["div", attrs];
    const rows = preview.map((cells) => ["tr", ...cells.map((cell) => ["td", cell])]);
    return [
      "div",
      { ...attrs, title: vi.editor.readOnly },
      ["table", ["tbody", ...rows]],
    ];
  },
});

/** Images, links, fields and other inline content kept as it is. */
export const OpaqueInline = Node.create({
  name: "opaqueInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { kind: json("kind", "other"), xml: json("xml", ""), text: json("text", "") };
  },

  parseHTML: () => [{ tag: "span[data-opaque]", priority: 100, getAttrs: ownOnly }],

  renderHTML({ node, HTMLAttributes }) {
    const { kind, text } = node.attrs as { kind: string; text: string };
    const labels: Record<string, string> = {
      image: vi.editor.image,
      note: "*",
      pageBreak: vi.editor.pageBreak,
    };
    return [
      "span",
      {
        ...HTMLAttributes,
        "data-opaque": "",
        "data-token": useDocumentInfo.getState().token,
        class: `opaque-inline opaque-${kind}`,
        title: kind === "marker" ? "" : vi.editor.readOnly,
      },
      labels[kind] ?? text,
    ];
  },

  renderText: ({ node }) => node.attrs.text,
});

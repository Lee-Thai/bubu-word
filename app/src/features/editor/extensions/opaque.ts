import { Node } from "@tiptap/core";
import type { Section } from "../../../ipc/types";
import { effectivePage } from "../../../shared/document/page";
import { twipsToPx } from "../../../shared/document/units";
import { vi } from "../../../shared/i18n/vi";
import { useDocumentInfo } from "../../../shared/state/documentInfo";

export interface Scoped {
  /** Which header or footer, or nothing for the text of the document. */
  scope: string;
}

/** Raw XML refers to its part of the file, so it only fits there. */
export const tokenOf = ({ scope }: Scoped) => useDocumentInfo.getState().token + scope;

export const ownOnly = (options: Scoped) => (el: HTMLElement | string) =>
  (el as HTMLElement).getAttribute("data-token") === tokenOf(options) ? null : false;

/** Kept as JSON in the clipboard. */
export const attribute = (name: string, fallback: unknown) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => JSON.parse(el.getAttribute(`data-${name}`) ?? "null"),
  renderHTML: (attrs: Record<string, unknown>) => ({
    [`data-${name}`]: JSON.stringify(attrs[name]),
  }),
});

/** The name of a section break stands in the margin, and must not be wider. */
function sectionName(section: Section | null) {
  const name = vi.editor.sectionBreak;
  const style = section && `max-width: ${twipsToPx(effectivePage(section.page, 0, 0).marginLeft)}px`;
  return ["span", { title: name, ...(style && { style }) }, name] as const;
}

/** A table or other block the editor shows but cannot change yet. */
export const OpaqueBlock = Node.create<Scoped>({
  name: "opaqueBlock",
  group: "block",
  atom: true,
  selectable: true,

  addOptions: () => ({ scope: "" }),

  addAttributes() {
    return {
      kind: attribute("kind", "other"), xml: attribute("xml", ""), preview: attribute("preview", []),
      section: attribute("section", null),
    };
  },

  parseHTML() {
    return [{ tag: "div[data-opaque]", getAttrs: ownOnly(this.options) }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { kind, preview, section } = node.attrs as {
      kind: string; preview: string[][]; section: Section | null;
    };
    const attrs = {
      ...HTMLAttributes,
      "data-opaque": "",
      "data-token": tokenOf(this.options),
      class: `opaque-block opaque-${kind}`,
    };
    if (kind === "section") return ["div", attrs, sectionName(section)];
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
export const OpaqueInline = Node.create<Scoped>({
  name: "opaqueInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions: () => ({ scope: "" }),

  addAttributes() {
    return { kind: attribute("kind", "other"), xml: attribute("xml", ""), text: attribute("text", "") };
  },

  parseHTML() {
    return [{ tag: "span[data-opaque]", priority: 100, getAttrs: ownOnly(this.options) }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { kind, text } = node.attrs as { kind: string; text: string };
    const labels: Record<string, string> = {
      image: vi.editor.image,
      note: "*",
    };
    return [
      "span",
      {
        ...HTMLAttributes,
        "data-opaque": "",
        "data-token": tokenOf(this.options),
        class: `opaque-inline opaque-${kind}`,
        title: kind === "marker" ? "" : vi.editor.readOnly,
      },
      labels[kind] ?? text,
    ];
  },

  renderText: ({ node }) => node.attrs.text,
});

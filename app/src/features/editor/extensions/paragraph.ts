import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { ParagraphBorders, ParagraphProps } from "../../../ipc/types";
import { effectiveIndents } from "../../../shared/document/indents";
import { selectedNodes } from "../../../shared/document/selection";
import { effectiveTabs } from "../../../shared/document/tabs";
import { twipsToPx } from "../../../shared/document/units";
import { useDocumentInfo, styleByName } from "../../../shared/state/documentInfo";
import { cssText, markCss, paragraphCss } from "../cssProps";
import { dropDirectFormatting } from "./directFormatting";

type Attrs = { [K in keyof ParagraphProps]: ParagraphProps[K] | null };

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    docParagraph: {
      /** Changes attributes of every paragraph in the selection. */
      setParagraphProps: (attrs: Attrs) => ReturnType;
      /** Applies a paragraph style, clearing direct paragraph formatting. */
      setParagraphStyle: (id: string) => ReturnType;
      clearFormatting: () => ReturnType;
    };
  }
}

const ATTRIBUTES = [
  "style", "align", "indentLeft", "indentRight", "indentFirst", "tabs", "spaceBefore",
  "spaceAfter", "contextualSpacing", "keepNext", "keepLines",
  "pageBreakBefore", "widowControl", "line", "list", "borders", "mark", "bookmark", "extra",
] as const;

export const PLAIN: Attrs = {
  style: null, align: null, indentLeft: null, indentRight: null, indentFirst: null,
  tabs: null, spaceBefore: null, spaceAfter: null, contextualSpacing: null, line: null, borders: null,
  keepNext: null, keepLines: null, pageBreakBefore: null, widowControl: null,
};

/** Attributes of normal text, whatever stands before it. */
export const FRESH: Attrs = { ...PLAIN, list: null, mark: null, bookmark: null, extra: null };

export function isHeading(node: PmNode) {
  const { styles } = useDocumentInfo.getState();
  const name = styles.find((s) => s.id === node.attrs.style)?.name ?? "";
  return /^(heading \d|title)$/i.test(name);
}

const line = { style: "single", size: 6, space: 1 };

/** A horizontal line. `between` keeps several in a row apart, which would share one otherwise. */
export const LINE: ParagraphBorders = { bottom: line, between: line };

/** Runs `change` on every selected paragraph. Returning null leaves it alone. */
export function updateParagraphs(
  tr: Transaction,
  change: (attrs: Attrs, pos: number) => Attrs | null,
): boolean {
  let found = false;
  // Cells selected together are separate ranges.
  selectedNodes(tr.doc, tr.selection, (node, pos) => {
    if (node.type.name !== "paragraph") return true;
    const next = change(node.attrs as Attrs, pos);
    if (next) tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...next });
    found = true;
    return false;
  });
  return found;
}

/** Attributes copied inside the app. Raw XML and list ids only fit the same document. */
function parseOwn(element: HTMLElement): Attrs | null {
  const raw = element.getAttribute("data-p");
  if (!raw) return null;
  try {
    const { token, ...attrs } = JSON.parse(raw);
    if (token !== useDocumentInfo.getState().token) return null;
    return attrs;
  } catch {
    return null;
  }
}

function parseForeign(element: HTMLElement): Attrs {
  const { styles } = useDocumentInfo.getState();
  const name = element.getAttribute("data-style-name");
  const align = element.style.textAlign;
  const list = element.getAttribute("data-list");
  return {
    style: (name && styleByName(styles, name)?.id) || null,
    align: (["center", "right", "justify"] as const).find((a) => a === align) ?? null,
    list: list
      ? { numId: Number(list), level: Number(element.getAttribute("data-level")) }
      : null,
  };
}

/** Bar tab stops draw a line down the paragraph and move no text. */
function barCss(node: PmNode): Record<string, string> {
  const bars = effectiveTabs(node.attrs).filter((t) => t.align === "bar");
  if (bars.length === 0) return {};
  const { left } = effectiveIndents(node);
  const line = "linear-gradient(currentColor, currentColor)";
  return {
    background: bars
      .map(({ pos }) => `${line} ${twipsToPx(pos - left)}px 0 / 1px 100% no-repeat`)
      .join(", "),
  };
}

/** Every block of text, including headings, quotes and list items, as in .docx. */
export const DocParagraph = Node.create({
  name: "paragraph",
  priority: 1000,
  group: "block",
  content: "inline*",
  // A paragraph pasted over an empty one keeps its own formatting.
  defining: true,

  addAttributes() {
    return Object.fromEntries(
      ATTRIBUTES.map((name) => [name, { default: null, rendered: false, parseHTML: () => null }]),
    );
  },

  parseHTML() {
    return [
      {
        tag: "p",
        getAttrs: (el) => parseOwn(el as HTMLElement) ?? parseForeign(el as HTMLElement),
      },
      { tag: "hr", attrs: { borders: LINE } },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const set = Object.fromEntries(
      Object.entries(node.attrs).filter(([, v]) => v !== null),
    ) as ParagraphProps;
    const own: Record<string, string> = {};
    if (Object.keys(set).length > 0) {
      own["data-p"] = JSON.stringify({ ...set, token: useDocumentInfo.getState().token });
      if (set.style) own["data-style"] = set.style;
      const css = cssText({
        ...paragraphCss(set),
        ...barCss(node),
        ...(set.mark && node.content.size === 0 ? markCss(set.mark) : {}),
      });
      if (css) own.style = css;
    }
    return ["p", mergeAttributes(HTMLAttributes, own), 0];
  },

  addCommands() {
    return {
      setParagraphProps:
        (attrs) =>
        ({ tr }) =>
          updateParagraphs(tr, () => attrs),
      setParagraphStyle:
        (id) =>
        ({ tr }) => {
          const { styles } = useDocumentInfo.getState();
          const isDefault = styles.find((s) => s.id === id)?.isDefault;
          return updateParagraphs(tr, (_, pos) => ({
            ...PLAIN,
            style: isDefault ? null : id,
            mark: dropDirectFormatting(tr, tr.doc.nodeAt(pos)!, pos),
          }));
        },
      clearFormatting:
        () =>
        ({ tr, commands }) => {
          // As in Word, a link stays a link.
          for (const name in tr.doc.type.schema.marks) {
            if (name !== "link") commands.unsetMark(name);
          }
          const result = updateParagraphs(tr, () => ({ ...PLAIN, mark: null }));
          if (tr.selection.empty) tr.setStoredMarks([]);
          return result;
        },
    };
  },

  addKeyboardShortcuts() {
    const align = (value: ParagraphProps["align"]) => () =>
      this.editor.commands.setParagraphProps({ align: value });
    return {
      "Mod-l": align("left"),
      "Mod-e": align("center"),
      "Mod-r": align("right"),
      "Mod-j": align("justify"),
      // A new paragraph after a heading is normal text, as in Word.
      Enter: () => {
        const { $from, empty } = this.editor.state.selection;
        const atEnd = $from.parentOffset === $from.parent.content.size;
        if (!empty || !atEnd || !isHeading($from.parent)) return false;
        return this.editor
          .chain()
          .splitBlock({ keepMarks: false })
          .setParagraphProps(FRESH)
          .run();
      },
    };
  },
});

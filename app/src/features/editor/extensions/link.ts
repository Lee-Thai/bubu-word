import { Mark } from "@tiptap/core";
import type { Mark as PmMark } from "@tiptap/pm/model";
import { Plugin, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { openLink } from "../../../ipc/system";
import {
  linkAt,
  linkStyleId,
  linkTarget,
  type LinkAttrs,
  type LinkTarget,
} from "../../../shared/document/links";
import type { Range } from "../../../shared/document/selection";
import { vi } from "../../../shared/i18n/vi";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { showError, showMessage } from "../../../shared/state/errorDialog";
import { isCommandKey, shortcut } from "../../../shared/ui/platform";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    docLink: {
      /** Makes a link of the selection, or changes the one at the cursor. */
      applyLink: (to: Partial<Pick<LinkAttrs, "url" | "anchor">>, text: string | null) => ReturnType;
      removeLink: () => ReturnType;
    };
  }
}

const ATTRIBUTES = ["url", "anchor", "tooltip", "extra", "charStyle"] as const;

const safeUrl = (url: string | null | undefined) =>
  url && /^(https?|mailto|tel|ftp):/i.test(url) ? url : null;

function parseLink(el: HTMLElement): Partial<LinkAttrs> | false {
  try {
    const { token, ...attrs } = JSON.parse(el.dataset.link ?? "");
    if (token === useDocumentInfo.getState().token) return attrs;
  } catch {
    // Not from this app.
  }
  const url = safeUrl(el.getAttribute("href"));
  return url ? { url, charStyle: linkStyleId() } : false;
}

/** Cells selected together are separate ranges. */
const rangesOf = ({ selection }: EditorState, { from, to }: LinkTarget): Range[] =>
  selection.ranges.length > 1
    ? selection.ranges.map(({ $from, $to }) => ({ from: $from.pos, to: $to.pos }))
    : [{ from, to }];

/** Entries of a table of contents open with a plain click. */
const isTocAnchor = ({ url, anchor }: Partial<LinkAttrs>) => !url && /^_Toc/.test(anchor ?? "");

function findBookmark(state: EditorState, name: string): number | null {
  const escaped = name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  let found: number | null = null;
  state.doc.descendants((node, pos) => {
    if (found === null && node.attrs.bookmark === name) found = pos;
    if (found === null && node.attrs.kind === "marker") {
      if ((node.attrs.xml as string).includes(`w:name="${escaped}"`)) found = pos;
    }
    return found === null;
  });
  return found;
}

export function follow(view: EditorView, { url, anchor }: LinkAttrs) {
  if (url) {
    const address = `${url}${anchor ? `#${anchor}` : ""}`;
    if (!safeUrl(url)) showMessage(vi.link.openFailed, vi.link.unsafe);
    else openLink(address).catch((error) => showError(vi.link.openFailed, error));
    return;
  }
  const pos = anchor === "_top" ? 0 : findBookmark(view.state, anchor ?? "");
  if (pos === null) return showMessage(vi.link.openFailed, vi.link.noBookmark);
  const selection = TextSelection.near(view.state.doc.resolve(pos));
  view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
  // As in Word, the place comes to the top, so that the text below it can be read.
  const { node } = view.domAtPos(selection.from);
  const element = node instanceof Element ? node : node.parentElement;
  element?.closest("p")?.scrollIntoView?.({ block: "start" });
}

const linkPlugin = () =>
  new Plugin({
    props: {
      handleDOMEvents: {
        // On the press, not on the click: after a very quick tap WebKit reports the release
        // before the press, and the click does not reach the link.
        mousedown(view, event) {
          if (event.button !== 0 || !isCommandKey(event)) return false;
          if (!(event.target as Element).closest("a")) return false;
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          const link = pos === undefined ? null : linkAt(view.state, pos)?.link;
          if (!link) return false;
          event.preventDefault();
          follow(view, link);
          return true;
        },
        click(_, event) {
          // The webview must never open a page in place of the app.
          if ((event.target as Element).closest("a")) event.preventDefault();
          return false;
        },
        auxclick(_, event) {
          if ((event.target as Element).closest("a")) event.preventDefault();
          return false;
        },
        dragstart(_, event) {
          // Dragging a link would drag its address. Selected text can still be moved.
          const link = (event.target as Element).closest?.("a");
          if (link && window.getSelection()?.isCollapsed) event.preventDefault();
          return false;
        },
      },
    },
  });

/** Text that leads to an address or to a bookmark. */
export const Link = Mark.create({
  name: "link",
  // Around all other marks, so that their colors win over the one of the link.
  priority: 1000,
  // Typing behind a link gives normal text.
  inclusive: false,

  addAttributes() {
    return Object.fromEntries(
      ATTRIBUTES.map((name) => [name, { default: null, rendered: false, parseHTML: () => null }]),
    );
  },

  parseHTML: () => [{ tag: "a", getAttrs: (el) => parseLink(el as HTMLElement) }],

  renderHTML({ mark }) {
    const { charStyle, ...link } = mark.attrs as LinkAttrs;
    const set = Object.fromEntries(Object.entries(mark.attrs).filter(([, v]) => v !== null));
    const address = `${link.url ?? ""}${link.anchor ? `#${link.anchor}` : ""}`;
    const attrs: Record<string, string> = {
      title: isTocAnchor(link)
        ? vi.toc.jump
        : `${link.tooltip ?? address}\n${vi.link.hint(shortcut(""))}`,
      "data-link": JSON.stringify({ ...set, token: useDocumentInfo.getState().token }),
    };
    if (safeUrl(link.url)) attrs.href = address;
    if (charStyle) attrs["data-char-style"] = charStyle;
    return ["a", attrs, 0];
  },

  addCommands() {
    return {
      applyLink:
        (to, text) =>
        ({ tr, state, dispatch }) => {
          const target = linkTarget(state);
          if (!target) return false;
          if (!dispatch) return true;
          const { from, link } = target;
          const mark = this.type.create({
            tooltip: link?.tooltip,
            extra: link?.extra,
            charStyle: link ? link.charStyle : linkStyleId(),
            url: to.url ?? null,
            anchor: to.anchor ?? null,
          });
          if (target.text === null || text === null || text === target.text) {
            for (const range of rangesOf(state, target)) {
              // Pictures cannot carry a link, so they must not look as if they did.
              state.doc.nodesBetween(range.from, range.to, (node, pos) => {
                if (!node.isText && node.type.name !== "hardBreak") return true;
                const end = Math.min(range.to, pos + node.nodeSize);
                tr.addMark(Math.max(range.from, pos), end, mark);
                return false;
              });
            }
            return true;
          }
          const $from = state.doc.resolve(from);
          const around: readonly PmMark[] =
            (target.to === from ? (state.storedMarks ?? $from.marks()) : null) ??
            $from.marksAcross(state.doc.resolve(target.to)) ??
            [];
          tr.replaceWith(from, target.to, state.schema.text(text, mark.addToSet(around)));
          const end = from + text.length;
          tr.setSelection(TextSelection.create(tr.doc, end));
          // Typing goes on as before the link.
          tr.setStoredMarks(around.filter((m) => m.type !== this.type));
          return true;
        },
      removeLink:
        () =>
        ({ tr, state, dispatch }) => {
          const target = linkTarget(state);
          if (!target?.link) return false;
          if (dispatch) {
            for (const { from, to } of rangesOf(state, target)) tr.removeMark(from, to, this.type);
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins: () => [linkPlugin()],
});


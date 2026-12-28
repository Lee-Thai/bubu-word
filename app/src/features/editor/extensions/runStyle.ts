import { Mark, mergeAttributes } from "@tiptap/core";
import Underline from "@tiptap/extension-underline";
import type { RunProps, VertAlign } from "../../../ipc/types";
import { currentFormat, type Toggle } from "../../../shared/document/currentFormat";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { cssText, runCss } from "../cssProps";
import { updateParagraphMarks } from "./paragraphMark";
import { setCharacter } from "./toggleCharacter";

export interface RunStyleAttrs {
  font?: string | null;
  fontAsian?: string | null;
  size?: number | null;
  color?: string | null;
  highlight?: string | null;
  shading?: string | null;
  vertAlign?: VertAlign | null;
  charStyle?: string | null;
  extra?: string[] | null;
  off?: Toggle[] | null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    runStyle: {
      setRunStyle: (attrs: RunStyleAttrs) => ReturnType;
      /** Toggles formatting that a paragraph style may already switch on. */
      toggleCharacter: (kind: Toggle) => ReturnType;
      toggleVertAlign: (value: VertAlign) => ReturnType;
    };
  }
}

const ATTRIBUTES = [
  "font", "fontAsian", "size", "color", "highlight", "shading", "vertAlign", "charStyle",
  "extra", "off",
] as const;

function parseOwn(element: HTMLElement): RunStyleAttrs | null {
  try {
    const { token, ...attrs } = JSON.parse(element.getAttribute("data-r") ?? "");
    if (token !== useDocumentInfo.getState().token) return null;
    return attrs;
  } catch {
    return null;
  }
}

export function parseColor(value: string): string | null {
  const rgb = /^rgb\((\d+), ?(\d+), ?(\d+)\)$/.exec(value);
  if (rgb) {
    return rgb
      .slice(1)
      .map((n) => Number(n).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }
  return /^#[0-9a-f]{6}$/i.test(value) ? value.slice(1).toUpperCase() : null;
}

function parseSize(value: string): number | null {
  const match = /^([\d.]+)(pt|px)$/.exec(value);
  if (!match) return null;
  const points = Number(match[1]) * (match[2] === "px" ? 0.75 : 1);
  return Math.max(2, Math.round(points * 2));
}

/** The colors Word writes for highlighted text, by their .docx names. */
const HIGHLIGHTS: Record<string, string> = {
  yellow: "yellow", lime: "green", aqua: "cyan", fuchsia: "magenta", blue: "blue",
  red: "red", navy: "darkBlue", teal: "darkCyan", green: "darkGreen", purple: "darkMagenta",
  maroon: "darkRed", olive: "darkYellow", gray: "darkGray", silver: "lightGray", black: "black",
};

function parseForeign(element: HTMLElement): RunStyleAttrs | false {
  const { fontFamily, fontSize, color, backgroundColor, verticalAlign } = element.style;
  const attrs: RunStyleAttrs = {
    font: fontFamily.split(",")[0].replace(/["']/g, "").trim() || null,
    size: parseSize(fontSize),
    color: parseColor(color),
    highlight: HIGHLIGHTS[backgroundColor] ?? null,
    shading: element.dataset.shading ?? null,
    vertAlign: (["super", "sub"] as const).find((v) => v === verticalAlign) ?? null,
  };
  // "inherit" and similar keywords are not font names.
  if (/^(inherit|initial|unset|var\(.*|-apple-system|system-ui)$/.test(attrs.font ?? "")) {
    attrs.font = null;
  }
  attrs.fontAsian = attrs.font;
  return Object.values(attrs).some((v) => v !== null) ? attrs : false;
}

/** Character formatting with a value: font, size, colors, super/subscript. */
export const RunStyle = Mark.create({
  name: "runStyle",
  // Goes around underline and strike, whose lines take the color of the text then.
  priority: 110,

  addAttributes() {
    return Object.fromEntries(
      ATTRIBUTES.map((name) => [name, { default: null, rendered: false, parseHTML: () => null }]),
    );
  },

  parseHTML() {
    return [
      {
        tag: "span",
        getAttrs: (el) => parseOwn(el as HTMLElement) ?? parseForeign(el as HTMLElement),
      },
      { tag: "sup", attrs: { vertAlign: "super" } },
      { tag: "sub", attrs: { vertAlign: "sub" } },
    ];
  },

  renderHTML({ mark, HTMLAttributes }) {
    const { vertAlign, charStyle, off, ...rest } = mark.attrs as RunStyleAttrs;
    const set = Object.fromEntries(
      Object.entries(mark.attrs).filter(([, v]) => v !== null),
    );
    const props = { ...rest } as RunProps;
    for (const kind of off ?? []) props[kind] = false;
    const own: Record<string, string> = {
      "data-r": JSON.stringify({ ...set, token: useDocumentInfo.getState().token }),
    };
    const css = cssText(runCss(props));
    if (css) own.style = css;
    if (charStyle) own["data-char-style"] = charStyle;
    if (vertAlign) own.class = `doc-${vertAlign}`;
    return ["span", mergeAttributes(HTMLAttributes, own), 0];
  },

  addCommands() {
    return {
      setRunStyle:
        (wanted) =>
        ({ commands, tr }) => {
          // A font that is picked is for all characters.
          const attrs = "font" in wanted ? { fontAsian: wanted.font, ...wanted } : wanted;
          const result = commands.setMark(this.name, attrs);
          // `off` is how the editor stores `false`, which toggling passes on itself.
          const { charStyle, off: _, ...props } = attrs;
          updateParagraphMarks(tr, charStyle ? { ...props, style: charStyle } : props);
          return result;
        },
      toggleCharacter:
        (kind) =>
        ({ chain, state, tr }) => {
          const format = currentFormat(state);
          if (!state.selection.empty) {
            setCharacter(tr, kind, !format[kind]);
            return true;
          }
          const inherited = format.inherited[kind] === true;
          const off = format.off.filter((k) => k !== kind);
          if (format[kind]) {
            const next = inherited ? [...off, kind] : off;
            const result = chain().unsetMark(kind);
            return (inherited ? result.setRunStyle({ off: next }) : result).run();
          }
          const result = format.off.length
            ? chain().setRunStyle({ off: off.length ? off : null })
            : chain();
          return (inherited ? result : result.setMark(kind)).run();
        },
      toggleVertAlign:
        (value) =>
        ({ commands, state }) =>
          commands.setRunStyle({
            vertAlign: currentFormat(state).vertAlign === value ? null : value,
          }),
    };
  },

  addKeyboardShortcuts() {
    const toggle = (kind: Toggle) => () => this.editor.commands.toggleCharacter(kind);
    return {
      "Mod-b": toggle("bold"),
      "Mod-i": toggle("italic"),
      "Mod-Shift-x": toggle("strike"),
      "Mod-Shift-=": () => this.editor.commands.toggleVertAlign("super"),
      "Mod-=": () => this.editor.commands.toggleVertAlign("sub"),
    };
  },
});

/** Underline that remembers its .docx line style, such as `double`. */
export const DocUnderline = Underline.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      toggleUnderline:
        () =>
        ({ commands, state, tr }) => {
          const on = currentFormat(state).underline;
          const result = on ? commands.unsetMark(this.name) : commands.setMark(this.name);
          updateParagraphMarks(tr, { underline: on ? null : "single" });
          return result;
        },
    };
  },

  addAttributes() {
    return {
      style: {
        default: "single",
        parseHTML: (el) => el.getAttribute("data-underline") ?? "single",
        renderHTML: ({ style }) => ({ "data-underline": style }),
      },
    };
  },
});

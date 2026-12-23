import type { Node } from "@tiptap/pm/model";
import type { FlowBlock } from "../../../ipc/layout";
import type { ParagraphProps } from "../../../ipc/types";
import { paragraphStyle, useDocumentInfo } from "../../../shared/state/documentInfo";
import { fitLines, measureLines } from "./lines";

/** What a paragraph says about itself or gets from its style. */
export type ReadProp = <K extends keyof ParagraphProps>(node: Node, name: K) => ParagraphProps[K];

export function propReader(): ReadProp {
  const { styles } = useDocumentInfo.getState();
  return (node, name) =>
    node.attrs[name] ?? paragraphStyle(styles, node.attrs.style)?.paragraph[name];
}

export const px = (value: string) => parseFloat(value) || 0;

/**
 * A number, or short text before a tab, takes no width when the first line starts that much
 * to the left. It would then stay next to the end of the page.
 */
export const isStiff = (dom: HTMLElement, css: CSSStyleDeclaration) =>
  css.getPropertyValue("--border-top") !== "" ||
  dom.hasAttribute("data-marker") ||
  px(css.textIndent) < 0;

interface Known {
  width: number;
  /** Height of the lines while nothing was between them. */
  height: number | null;
  parts: number[][];
}

/** Measuring lines is slow. Paragraphs that did not change keep them. */
const known = new WeakMap<Node, Known>();

export interface MeasuredParagraph {
  block: FlowBlock & { type: "paragraph" };
  /** Lines above the text belong to the paragraph, unlike the space. */
  roomTop: number;
  stiff: boolean;
}

/** `isDivided` tells whether the end of a page is between two heights in the window. */
export function measureParagraph(
  node: Node,
  dom: HTMLElement,
  scale: number,
  prop: ReadProp,
  isDivided: (top: number, bottom: number) => boolean,
): MeasuredParagraph {
  const css = getComputedStyle(dom);
  const space = (side: "before" | "after") =>
    px(css.getPropertyValue(`--${side}`) || css.getPropertyValue(`--space-${side}`));
  const [before, after] = [space("before"), space("after")];
  const [above, below] = [px(css.paddingTop), px(css.paddingBottom)];
  const rect = dom.getBoundingClientRect();
  const divided = isDivided(rect.top, rect.bottom);
  const height = rect.height / scale - above - below;
  // Sections with smaller pages leave some room free at the sides.
  const width = rect.width / scale - px(css.borderLeftWidth) - px(css.borderRightWidth);

  let lines = known.get(node);
  const outdated =
    !lines ||
    Math.abs(lines.width - width) > 0.01 ||
    (!divided && (lines.height === null || Math.abs(lines.height - height) > 0.05));
  if (outdated) {
    const parts = measureLines(dom, scale);
    lines = {
      width,
      height: divided ? null : height,
      parts: divided ? parts : fitLines(parts, height),
    };
    known.set(node, lines);
  }
  const parts = lines!.parts.map((part) => [...part]);
  const roomTop = above - before;
  const filled = parts.filter((part) => part.length > 0);
  const [first, last] = [filled[0], filled[filled.length - 1]];
  if (first && last) {
    first[0] += roomTop;
    last[last.length - 1] += below - after;
  }
  return {
    block: {
      type: "paragraph",
      before,
      after,
      parts,
      keepNext: prop(node, "keepNext") ?? false,
      keepLines: prop(node, "keepLines") ?? false,
      pageBreakBefore: prop(node, "pageBreakBefore") ?? false,
      widowControl: prop(node, "widowControl") ?? true,
    },
    roomTop,
    stiff: isStiff(dom, css),
  };
}

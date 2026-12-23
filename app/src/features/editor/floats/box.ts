import type { Node } from "@tiptap/pm/model";
import type { Area } from "../../../ipc/layout";
import type { DocxDrawing, FloatPlace } from "../../../ipc/types";
import type { ImageAttrs } from "../../../shared/document/images";

export interface FloatAttrs {
  width: number;
  height: number;
  float: FloatPlace;
}

/** Size and place of a picture or drawing that stands freely on the page. */
export function floatOf(node: Node | null | undefined): FloatAttrs | null {
  const attrs: Pick<ImageAttrs, "width" | "height"> & { float?: FloatPlace | null } | null =
    node?.type.name === "image" ? (node.attrs as ImageAttrs)
    : node?.type.name === "drawing" ? (node.attrs.drawing as DocxDrawing)
    : null;
  return attrs?.float ? (attrs as FloatAttrs) : null;
}

/** What the editor shows of it. */
export interface FloatView {
  /** Its place in the text. */
  readonly dom: HTMLElement;
  readonly box: HTMLElement;
  /** Where it is on the pages. */
  at: { x: number; y: number } | null;
  /** Selects it when the mouse is pressed. */
  grab: (event: MouseEvent) => void;
  /** Whether a click at a point of the window means it, when it is behind the text. */
  isAt: (x: number, y: number) => boolean;
}

const views = new WeakMap<object, FloatView>();

export const registerFloat = (view: FloatView) => void views.set(view.dom, view);

export const floatViewOf = (dom: unknown) =>
  typeof dom === "object" && dom ? views.get(dom) : undefined;

/** Handles and thick lines are drawn a little outside. */
const ROOM = 8;

/** Puts it on its page, from the place it has in the text. */
export function placeFloat(view: FloatView, to: Area, anchor: Area, page: Area, level: number) {
  view.at = { x: to.left, y: to.top };
  const { style } = view.box;
  style.left = `${to.left - anchor.left}px`;
  style.top = `${to.top - anchor.top}px`;
  style.zIndex = `${level}`;
  // The paper ends there, but the handles are always complete.
  const sides = [page.top - to.top, to.right - page.right, to.bottom - page.bottom, page.left - to.left];
  const cut = sides.map((side) => (side > 0 ? `${side}px` : `${-ROOM}px`));
  style.clipPath = sides.some((side) => side > 0) ? `inset(${cut.join(" ")})` : "";
  style.visibility = "";
}

export const holds = ({ left, top, right, bottom }: DOMRect, x: number, y: number, room = 0) =>
  x >= left - room && x <= right + room && y >= top - room && y <= bottom + room;

import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { type EditorState, NodeSelection, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { FloatPlace } from "../../../ipc/types";
import {
  type FloatSide, type ImageAttrs, imageFormat, type Placement,
} from "../../../shared/document/images";
import { fitted } from "../images/geometry";
import { roomAt } from "../images/insert";
import { arrangeFloats, floatsIn } from "./arrange";
import { besideText } from "./besideText";
import { floatOf, floatViewOf } from "./box";
import { moveFloat, orderBeyond, positionsAt } from "./move";
import { paperOf } from "./paper";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    floats: {
      /** Puts the selected picture into the text, in front of it or behind it. */
      placeImage: (placement: Placement) => ReturnType;
      /** Aligns a free picture between the margins. */
      alignFloat: (align: FloatSide) => ReturnType;
      /** Puts a free picture above or below all others. */
      restackImage: (side: "top" | "bottom") => ReturnType;
    };
  }
}

const isFloat = (node: Node | null | undefined) => node?.type.name === "image" && !!node.attrs.float;

/** Changes the selected picture and keeps it selected. */
function change(state: EditorState, tr: Transaction, attrs: Partial<ImageAttrs>) {
  const { from, node } = state.selection as NodeSelection;
  tr.setNodeMarkup(from, undefined, { ...node.attrs, ...attrs });
  tr.setSelection(NodeSelection.create(tr.doc, from));
}

/** Where a picture in the text is on the page, so that it stays there when it gets free. */
function placeInText(view: EditorView, pos: number): Pick<FloatPlace, "x" | "y"> {
  const dom = view.nodeDOM(pos);
  const paper = paperOf(view);
  const paragraph = dom instanceof HTMLElement ? dom.closest("p") : null;
  if (!paper || !paragraph) {
    return { x: { from: "column", offset: 0 }, y: { from: "paragraph", offset: 0 } };
  }
  const { left, top, bottom } = paper.area((dom as HTMLElement).getBoundingClientRect());
  return positionsAt(paragraph, paper, paper.pageAt((top + bottom) / 2), left, top);
}

const STEP = 1;
const LONG_STEP = 10;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

/** Moves the selected picture with the arrow keys. */
function nudge(view: EditorView, event: KeyboardEvent): boolean {
  const { selection } = view.state;
  const arrow = ARROWS[event.key];
  if (!arrow || event.metaKey || event.ctrlKey || event.altKey) return false;
  if (!(selection instanceof NodeSelection) || !isFloat(selection.node)) return false;
  if (imageFormat(view.state)?.cropping) return false;
  const at = floatViewOf(view.nodeDOM(selection.from))?.at;
  const step = event.shiftKey ? LONG_STEP : STEP;
  if (at) moveFloat(view, selection.from, at.x + arrow[0] * step, at.y + arrow[1] * step, false);
  return true;
}

/**
 * The place of a free picture in the text cannot be seen, so the keys go past it: to delete
 * the letter behind it, not the picture, and to never seem to do nothing.
 */
function skipPlaces(view: EditorView, event: KeyboardEvent) {
  const back = event.key === "ArrowLeft" || event.key === "Backspace";
  if (!back && event.key !== "ArrowRight" && event.key !== "Delete") return;
  const { selection, doc, tr } = view.state;
  const isArrow = event.key.startsWith("Arrow");
  if (!(selection instanceof TextSelection) || (!selection.empty && !(isArrow && event.shiftKey))) return;
  let { $head } = selection;
  while (floatOf(back ? $head.nodeBefore : $head.nodeAfter)) {
    $head = doc.resolve($head.pos + (back ? -1 : 1));
  }
  if ($head.pos === selection.head) return;
  const anchor = selection.empty && !event.shiftKey ? $head.pos : selection.anchor;
  view.dispatch(tr.setSelection(TextSelection.create(doc, anchor, $head.pos)));
}

/** Pictures in front of and behind the text, such as stamps and signatures. */
export const Floats = Extension.create({
  name: "floats",
  // Before everything else that handles these keys.
  priority: 1250,

  addCommands() {
    return {
      placeImage:
        (placement) =>
        ({ state, tr, view, dispatch }) => {
          const format = imageFormat(state);
          if (!format) return false;
          if (!dispatch || format.placement === placement) return true;
          const { from, $from, node } = state.selection as NodeSelection;
          const attrs = node.attrs as ImageAttrs;
          if (placement === "inline") {
            change(state, tr, { ...fitted(attrs, roomAt($from)), float: null });
            return true;
          }
          const float = attrs.float ?? {
            order: orderBeyond(state.doc, "top"),
            ...placeInText(view, from),
          };
          change(state, tr, { float: { ...float, behind: placement === "behind" } });
          return true;
        },
      alignFloat:
        (align) =>
        ({ state, tr, dispatch }) => {
          if (!imageFormat(state)) return false;
          const { node } = state.selection as NodeSelection;
          if (!isFloat(node)) return false;
          if (dispatch) {
            change(state, tr, {
              float: { ...node.attrs.float, x: { from: "margin", offset: 0, align } },
            });
          }
          return true;
        },
      restackImage:
        (side) =>
        ({ state, tr, dispatch }) => {
          if (!imageFormat(state)) return false;
          const { node } = state.selection as NodeSelection;
          if (!isFloat(node)) return false;
          if (dispatch) {
            change(state, tr, { float: { ...node.attrs.float, order: orderBeyond(state.doc, side) } });
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins: () => [
    besideText(),
    new Plugin({
      view: () => ({
        update(view, before) {
          // New ones are hidden until they have a place. Do not wait for the pages.
          if (view.state.doc === before.doc) return;
          if (floatsIn(view).some(({ image }) => !image.at)) void arrangeFloats(view);
        },
      }),
      props: {
        handleKeyDown(view, event) {
          if (event.isComposing) return false;
          if (nudge(view, event)) return true;
          skipPlaces(view, event);
          return false;
        },
      },
    }),
  ],
});

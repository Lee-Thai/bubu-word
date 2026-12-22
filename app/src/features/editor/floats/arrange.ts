import type { EditorView } from "@tiptap/pm/view";
import { type Area, placeFloats } from "../../../ipc/layout";
import { EMU_PER_PX, type ImageAttrs } from "../../../shared/document/images";
import { type ImageView, imageViewOf } from "../images/view";
import { paperOf } from "./paper";
import { surroundingsOf } from "./surroundings";

/** A picture that stands freely on a page. */
export interface PlacedFloat extends Area {
  image: ImageView;
  /** Index of the page. What is outside of it is cut off. */
  page: number;
  behind: boolean;
}

/** Views and attributes of all free pictures, in the order they have in the text. */
export function floatsIn(view: EditorView): { image: ImageView; attrs: ImageAttrs }[] {
  const found: { image: ImageView; attrs: ImageAttrs }[] = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== "image" || !node.attrs.float) return;
    const image = imageViewOf(view.nodeDOM(pos));
    if (image) found.push({ image, attrs: node.attrs as ImageAttrs });
  });
  return found;
}

/**
 * Puts all free pictures of an editor where they belong. Gives them from the lowest to the
 * one that covers all others, or null when they could not be placed.
 */
export async function arrangeFloats(view: EditorView): Promise<PlacedFloat[] | null> {
  const paper = paperOf(view);
  if (!paper) return null;
  const { doc } = view.state;
  const floats = floatsIn(view);
  if (floats.length === 0) return [];
  const around = floats.map(({ image }) => surroundingsOf(image.dom, paper));
  let places: [number, number][];
  try {
    places = await placeFloats(
      floats.map(({ attrs }, i) => ({
        width: attrs.width / EMU_PER_PX,
        height: attrs.height / EMU_PER_PX,
        float: attrs.float!,
        around: around[i],
        emu: 1 / EMU_PER_PX,
      })),
    );
  } catch {
    // Outside of the app there is nobody to ask.
    return null;
  }
  // The next layout will do it for the text as it is by then.
  if (view.isDestroyed || view.state.doc !== doc) return null;
  // It may have been scrolled meanwhile.
  const now = paperOf(view);
  if (!now) return null;

  const placed = floats.map(({ image, attrs }, i): PlacedFloat & { order: number } => {
    const [left, top] = places[i];
    return {
      image,
      page: around[i].index,
      behind: attrs.float!.behind,
      order: attrs.float!.order,
      left,
      top,
      right: left + attrs.width / EMU_PER_PX,
      bottom: top + attrs.height / EMU_PER_PX,
    };
  });
  // Sorting keeps the order of the text for equal ones, so that the last covers the others.
  placed.sort((a, b) => Number(b.behind) - Number(a.behind) || a.order - b.order);
  const lowest = placed.filter(({ behind }) => behind).length;
  placed.forEach((float, i) => {
    const anchor = now.area(float.image.dom.getBoundingClientRect());
    float.image.place(float, anchor, now.page(float.page), float.behind ? i - lowest : i + 1);
  });
  return placed;
}

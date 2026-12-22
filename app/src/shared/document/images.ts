import { type EditorState, NodeSelection, PluginKey } from "@tiptap/pm/state";
import type { Crop, FloatPlace } from "../../ipc/types";

export const EMU_PER_CM = 360_000;
export const EMU_PER_PX = 9525;
export const EMU_PER_TWIP = 635;
/** The limits Word has: 55.88 cm. The lower one keeps a picture that can be grabbed. */
export const MIN_IMAGE = 36_000;
export const MAX_IMAGE = 20_116_800;

export interface ImageAttrs {
  id: string;
  width: number;
  height: number;
  crop: Crop | null;
  /** Null for a picture that stands in the text like a letter. */
  float: FloatPlace | null;
  xml: string | null;
}

/** Position of the picture being cropped. */
export const cropKey = new PluginKey<number | null>("imageCrop");

export type Placement = "inline" | "front" | "behind";
export type FloatSide = "left" | "center" | "right";

export interface ImageFormat {
  width: number;
  height: number;
  cropping: boolean;
  placement: Placement;
  /** How a free picture is aligned between the margins. */
  align: FloatPlace["x"]["align"] | null;
}

/** The selected picture, or null. */
export function imageFormat(state: EditorState): ImageFormat | null {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "image") return null;
  const { width, height, float } = selection.node.attrs as ImageAttrs;
  return {
    width,
    height,
    cropping: cropKey.getState(state) === selection.from,
    placement: !float ? "inline" : float.behind ? "behind" : "front",
    align: (float?.x.from === "margin" && float.x.align) || null,
  };
}

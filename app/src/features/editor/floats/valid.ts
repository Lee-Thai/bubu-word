import type { FloatPlace, FloatPosition } from "../../../ipc/types";

const BOTH = ["page", "margin", "insideMargin", "outsideMargin"];
const ACROSS = {
  from: [...BOTH, "column", "character", "leftMargin", "rightMargin"],
  align: ["left", "center", "right", "inside", "outside"],
};
const DOWN = {
  from: [...BOTH, "paragraph", "line", "topMargin", "bottomMargin"],
  align: ["top", "center", "bottom", "inside", "outside"],
};

/** More than any page. */
const FARTHEST = 2 ** 31 - 1;

function validPosition(value: FloatPosition | undefined, known: typeof ACROSS): FloatPosition | null {
  if (!value || !known.from.includes(value.from)) return null;
  const { from, offset, align } = value;
  if (!Number.isInteger(offset) || Math.abs(offset) > FARTHEST) return null;
  if (align === undefined) return { from, offset };
  return known.align.includes(align) ? { from, offset, align } : null;
}

/**
 * The place of a picture that comes from the clipboard, where anything can be. Null when a
 * file could not hold it.
 */
export function validFloat(float: FloatPlace | null | undefined): FloatPlace | null {
  const x = validPosition(float?.x, ACROSS);
  const y = validPosition(float?.y, DOWN);
  if (!float || !x || !y) return null;
  const { behind, order } = float;
  const known = Number.isInteger(order) && order >= 0 && order < 2 ** 32;
  return known ? { behind: behind === true, order, x, y } : null;
}

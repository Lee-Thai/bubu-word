import type { Crop } from "../../../ipc/types";
import { MAX_IMAGE, MIN_IMAGE } from "../../../shared/document/images";

/** Crops are stored in 1/1000 percent. */
export const WHOLE = 100_000;
export const NO_CROP: Crop = { left: 0, top: 0, right: 0, bottom: 0 };

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];

export interface Size {
  width: number;
  height: number;
}

/** Which way a handle points: -1, 0 or 1 for each direction. */
const direction = (handle: Handle) => ({
  x: handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0,
  y: handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0,
});

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Scales both sides alike, within the limits. */
export function scaled({ width, height }: Size, scale: number): Size {
  const least = MIN_IMAGE / Math.min(width, height);
  const most = MAX_IMAGE / Math.max(width, height);
  // A very long picture cannot keep to both limits. The upper one matters for Word.
  const factor = Math.min(most, Math.max(least, scale));
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

/** Size after dragging a handle. Corners keep the proportions, sides stretch, as in Word. */
export function resized(size: Size, handle: Handle, dx: number, dy: number): Size {
  const { width, height } = size;
  const { x, y } = direction(handle);
  if (x !== 0 && y !== 0) {
    // How far the pointer went along the diagonal.
    const along = (width + x * dx) * width + (height + y * dy) * height;
    return scaled(size, along / (width ** 2 + height ** 2));
  }
  const side = (length: number, by: number) =>
    by === 0 ? length : Math.round(clamp(length + by, MIN_IMAGE, MAX_IMAGE));
  return { width: side(width, x * dx), height: side(height, y * dy) };
}

/** Makes a picture fit, keeping its proportions. Small pictures stay as they are. */
export const fitted = (size: Size, most: Size): Size =>
  scaled(size, Math.min(1, most.width / size.width, most.height / size.height));

/** Size of the whole picture, with the parts that are cut off. */
export function uncropped({ width, height }: Size, crop: Crop): Size {
  return {
    width: (width * WHOLE) / (WHOLE - crop.left - crop.right),
    height: (height * WHOLE) / (WHOLE - crop.top - crop.bottom),
  };
}

/** Crop and size after dragging a handle of the crop frame. The picture itself stays. */
export function cropped(
  size: Size,
  crop: Crop,
  handle: Handle,
  dx: number,
  dy: number,
): Size & { crop: Crop } {
  const whole = uncropped(size, crop);
  const { x, y } = direction(handle);
  const move = (start: number, opposite: number, by: number, length: number) => {
    const most = WHOLE - opposite - Math.ceil((MIN_IMAGE / length) * WHOLE);
    // Not past the edge of the picture, unless the file has it there already.
    const least = Math.min(0, start);
    return Math.round(clamp(start + (by / length) * WHOLE, least, Math.max(start, most)));
  };
  const next = { ...crop };
  if (x < 0) next.left = move(crop.left, crop.right, dx, whole.width);
  if (x > 0) next.right = move(crop.right, crop.left, -dx, whole.width);
  if (y < 0) next.top = move(crop.top, crop.bottom, dy, whole.height);
  if (y > 0) next.bottom = move(crop.bottom, crop.top, -dy, whole.height);
  return {
    width: Math.max(1, Math.round((whole.width * (WHOLE - next.left - next.right)) / WHOLE)),
    height: Math.max(1, Math.round((whole.height * (WHOLE - next.top - next.bottom)) / WHOLE)),
    crop: next,
  };
}

/**
 * Sizes of a turned picture from Word, before turning and as it looks on the page. Word
 * gives the sides swapped when the picture lies more on its side than upright.
 */
export function turnedSize({ width, height }: Size, degrees: number): Record<"before" | "after", Size> {
  const lying = Math.round(degrees / 90) % 2 !== 0;
  const before = lying ? { width: height, height: width } : { width, height };
  const angle = (degrees * Math.PI) / 180;
  const [sin, cos] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];
  return {
    before,
    after: {
      width: Math.round(before.width * cos + before.height * sin),
      height: Math.round(before.width * sin + before.height * cos),
    },
  };
}

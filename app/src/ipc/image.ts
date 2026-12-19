import { invoke } from "@tauri-apps/api/core";
import type { Crop } from "./types";

/** Natural size in EMU. The id is the path inside the package. */
export interface AddedImage {
  id: string;
  width: number;
  height: number;
}

/** Shows the open dialog. Resolves to null when the user cancels. */
export async function pickImage(): Promise<Blob | null> {
  const data = await invoke<ArrayBuffer>("pick_image");
  return data.byteLength > 0 ? new Blob([data]) : null;
}

/** Rejects with `imageFormat` when the picture has to be converted first. */
export const addImage = (data: ArrayBuffer) => invoke<AddedImage>("add_image", new Uint8Array(data));

export const readImage = (id: string) => invoke<ArrayBuffer>("read_image", { id });

export const imageSize = (id: string) => invoke<[number, number]>("image_size", { id });

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

export async function readClipboardImage(): Promise<Pixels | null> {
  const buffer = await invoke<ArrayBuffer>("read_clipboard_image");
  if (buffer.byteLength <= 8) return null;
  const header = new DataView(buffer);
  return {
    width: header.getUint32(0, true),
    height: header.getUint32(4, true),
    data: new Uint8ClampedArray(buffer, 8),
  };
}

/** Mirrored first, then rotated clockwise. */
export interface Turn {
  degrees: number;
  mirrorX: boolean;
  mirrorY: boolean;
}

/** A picture that Word copied along with text. The size is that of the visible part in EMU. */
export interface CopiedImage {
  size: { width: number; height: number } | null;
  crop: Crop;
  turn: Turn;
  /** Null for formats that cannot be shown. */
  data: Blob | null;
}

/** Pictures of the copied text, in order. */
export async function readClipboardRtfImages(): Promise<CopiedImage[]> {
  const buffer = await invoke<ArrayBuffer>("read_clipboard_rtf_images");
  let end = 4 + new DataView(buffer).getUint32(0, true);
  const list: (Omit<CopiedImage, "data"> & { length: number })[] = JSON.parse(
    new TextDecoder().decode(buffer.slice(4, end)),
  );
  return list.map(({ length, ...rest }) => {
    const start = end;
    end += length;
    return { ...rest, data: length > 0 ? new Blob([buffer.slice(start, end)]) : null };
  });
}

import { type AddedImage, addImage, type Pixels, type Turn } from "../../../ipc/image";
import type { Crop } from "../../../ipc/types";
import { type Size, turnedSize, WHOLE } from "./geometry";
import { toDataUrl } from "./media";

const UNREADABLE = { code: "imageUnreadable" };

/** What the bytes are. The names and types files come with are often missing or wrong. */
export function pictureType(bytes: Uint8Array): string | null {
  const text = String.fromCharCode(...bytes.subarray(0, 12));
  if (text.startsWith("\x89PNG")) return "image/png";
  if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (text.startsWith("GIF8")) return "image/gif";
  if (text.startsWith("BM")) return "image/bmp";
  if (text.startsWith("II*\0") || text.startsWith("MM\0*")) return "image/tiff";
  if (text.startsWith("RIFF") && text.slice(8) === "WEBP") return "image/webp";
  if (text.slice(4, 8) !== "ftyp") return null;
  return text.slice(8) === "avif" ? "image/avif" : "image/heic";
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(UNREADABLE)), type, 0.92),
  );

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext("2d")! };
}

async function decode(data: ArrayBuffer, type: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = await toDataUrl(new Blob([data], { type }));
  await image.decode().catch(() => Promise.reject(UNREADABLE));
  return image;
}

export const isTurned = ({ degrees, mirrorX, mirrorY }: Turn) =>
  degrees % 360 !== 0 || mirrorX || mirrorY;

/**
 * Draws a turned picture from Word as it looks on the page, because this app cannot keep
 * the turn. What was cropped is gone afterwards.
 */
export async function drawTurned(blob: Blob, size: Size, crop: Crop, turn: Turn) {
  const image = await decode(await blob.arrayBuffer(), "image/png");
  const [x, y] = [crop.left / WHOLE, crop.top / WHOLE];
  const source = {
    width: image.naturalWidth * (1 - x - crop.right / WHOLE),
    height: image.naturalHeight * (1 - y - crop.bottom / WHOLE),
  };
  const { before, after } = turnedSize(size, turn.degrees);
  // Pixels for each unit of length, so that nothing gets coarser.
  const scale = Math.max(source.width / before.width, source.height / before.height);
  const pixels = (length: number) => Math.max(1, Math.round(length * scale));
  const { canvas, context } = canvasOf(pixels(after.width), pixels(after.height));
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((turn.degrees * Math.PI) / 180);
  context.scale(turn.mirrorX ? -1 : 1, turn.mirrorY ? -1 : 1);
  const [width, height] = [before.width * scale, before.height * scale];
  context.drawImage(
    image,
    x * image.naturalWidth,
    y * image.naturalHeight,
    source.width,
    source.height,
    -width / 2,
    -height / 2,
    width,
    height,
  );
  return { blob: await toBlob(canvas, "image/png"), size: after };
}

/** Draws a picture anew, upright and in a format that .docx can hold. */
async function convert(data: ArrayBuffer): Promise<Blob> {
  const type = pictureType(new Uint8Array(data));
  if (!type) throw UNREADABLE;
  const image = await decode(data, type);
  const { canvas, context } = canvasOf(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, 0, 0);
  // Photos would grow many times as PNG. The others may have sharp lines or be see-through.
  const photo = type === "image/jpeg" || type === "image/heic";
  return toBlob(canvas, photo ? "image/jpeg" : "image/png");
}

/** Adds a picture to the open document, converting it when needed. */
export async function addPicture(blob: Blob): Promise<AddedImage> {
  const data = await blob.arrayBuffer();
  try {
    return await addImage(data);
  } catch (error) {
    if ((error as { code?: string })?.code !== "imageFormat") throw error;
  }
  const converted = await convert(data);
  return addImage(await converted.arrayBuffer());
}

export function pixelsToBlob({ width, height, data }: Pixels): Promise<Blob> {
  const { canvas, context } = canvasOf(width, height);
  context.putImageData(new ImageData(data, width, height), 0, 0);
  return toBlob(canvas, "image/png");
}

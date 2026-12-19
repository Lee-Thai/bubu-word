import { readImage } from "../../../ipc/image";
import { useDocumentInfo } from "../../../shared/state/documentInfo";

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
};

/** Pictures of the open document as data URLs, the only kind the CSP allows. */
let token = "";
let loading = new Map<string, Promise<string>>();
let loaded = new Map<string, string>();

export function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function refresh() {
  const current = useDocumentInfo.getState().token;
  if (token === current) return;
  token = current;
  loading = new Map();
  loaded = new Map();
}

/** The picture if it was shown before. Copying needs it without waiting. */
export function loadedImage(id: string): string | undefined {
  refresh();
  return loaded.get(id);
}

export function loadImage(id: string): Promise<string> {
  refresh();
  const known = loading.get(id);
  if (known) return known;
  const target = loaded;
  const type = MIME[id.split(".").pop()!.toLowerCase()] ?? "image/png";
  const source = readImage(id)
    .then((data) => toDataUrl(new Blob([data], { type })))
    .then((url) => {
      target.set(id, url);
      return url;
    });
  loading.set(id, source);
  return source;
}

import type { ResolvedPos } from "@tiptap/pm/model";
import { AllSelection, NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { CopiedImage } from "../../../ipc/image";
import type { Crop } from "../../../ipc/types";
import {
  EMU_PER_PX,
  EMU_PER_TWIP,
  type ImageAttrs,
  MAX_IMAGE,
} from "../../../shared/document/images";
import { pageAround } from "../../../shared/document/sections";
import { paragraphStyle, useDocumentInfo } from "../../../shared/state/documentInfo";
import { validFloat } from "../floats/valid";
import { availableWidth } from "../tables/grid";
import { addPicture, drawTurned, isTurned } from "./convert";
import { fitted, NO_CROP, type Size, WHOLE } from "./geometry";

/** The room for a picture at a place: between the margins, or inside the table cell. */
export function roomAt($pos: ResolvedPos): Size {
  const { page: current, styles } = useDocumentInfo.getState();
  const page = pageAround($pos) ?? current;
  const attrs = $pos.parent.attrs;
  const style = paragraphStyle(styles, attrs.style)?.paragraph;
  const indent = (side: "indentLeft" | "indentRight") =>
    Math.max(0, attrs[side] ?? style?.[side] ?? 0);
  const width = availableWidth($pos) - indent("indentLeft") - indent("indentRight");
  const height = page ? page.height - page.marginTop - page.marginBottom : MAX_IMAGE;
  return { width: Math.max(300, width) * EMU_PER_TWIP, height: Math.max(300, height) * EMU_PER_TWIP };
}

/** Puts pictures at the cursor and selects the last one. Selected text is replaced. */
export async function insertPictures(view: EditorView, blobs: Blob[]) {
  for (const blob of blobs) {
    const added = await addPicture(blob);
    // The user may have opened another document meanwhile.
    if (view.isDestroyed) return;
    const { tr, selection, schema } = view.state;
    if (!(selection instanceof TextSelection || selection instanceof AllSelection)) {
      // A selected picture or cell stays. The new picture goes after or into it.
      const after = selection instanceof NodeSelection;
      const near = after ? selection.$to : selection.$from;
      tr.setSelection(TextSelection.near(near, after ? -1 : 1));
      if (after && selection.node.isInline) tr.setSelection(TextSelection.create(tr.doc, selection.to));
    }
    tr.deleteSelection();
    const { from, $from } = tr.selection;
    const size = fitted(added, roomAt($from));
    tr.insert(from, schema.nodes.image.create({ id: added.id, ...size }));
    tr.setSelection(NodeSelection.create(tr.doc, tr.mapping.maps.at(-1)!.map(from, -1)));
    view.dispatch(tr.scrollIntoView());
  }
}

function dataUrlToBlob(url: string): Blob | null {
  const [, encoded] = /^data:image\/[^,]*;base64,(.*)$/s.exec(url) ?? [];
  if (!encoded) return null;
  try {
    return new Blob([Uint8Array.from(atob(encoded.trim()), (c) => c.charCodeAt(0))]);
  } catch {
    return null;
  }
}

const EMU_PER_INCH = 914_400;

const isLength = (value: unknown): value is number =>
  typeof value === "number" && value > 0 && value <= MAX_IMAGE;

/** Null for no crop, and for one that leaves nothing. */
function validCrop(crop: Crop): Crop | null {
  const { left, top, right, bottom } = crop;
  const sides = [left, top, right, bottom];
  const valid = sides.every(Number.isInteger) && left + right < WHOLE && top + bottom < WHOLE;
  return valid && sides.some((side) => side !== 0) ? { left, top, right, bottom } : null;
}

type CopiedAttrs = Size & Pick<ImageAttrs, "crop" | "float">;

/** Size, crop and place of a picture copied from another document of this app. */
function copiedAttrs(img: HTMLImageElement): CopiedAttrs | null {
  try {
    const { width, height, crop, float } = JSON.parse(img.dataset.image ?? "null") as ImageAttrs;
    if (!isLength(width) || !isLength(height)) return null;
    return { width, height, crop: crop && validCrop(crop), float: validFloat(float) };
  } catch {
    return null;
  }
}

/** Size given by a web page or another program. */
function htmlSize(img: HTMLImageElement, natural: Size): Size {
  const length = (name: "width" | "height") => {
    const px = /^([\d.]+)(px)?$/.exec(img.style[name] || (img.getAttribute(name) ?? ""))?.[1];
    const emu = Math.round(Number(px ?? 0) * EMU_PER_PX);
    return isLength(emu) ? emu : 0;
  };
  const [width, height] = [length("width"), length("height")];
  if (width && height) return { width, height };
  const scale = width ? width / natural.width : height ? height / natural.height : 1;
  return { width: natural.width * scale, height: natural.height * scale };
}

export interface Adopted {
  html: string;
  /** Pictures that only a link or a path stood for, which this app never follows. */
  missing: number;
  error: unknown;
}

const ownToken = () => useDocumentInfo.getState().token;

/** Whether pasted HTML has pictures that are not yet part of this document. */
export const hasForeignPictures = (html: string) =>
  /<img\b/i.test(html) && foreign(new DOMParser().parseFromString(html, "text/html")).length > 0;

const foreign = (dom: Document) =>
  [...dom.querySelectorAll("img")].filter((img) => img.dataset.token !== ownToken());

/**
 * Size of a picture from Word. RTF has it rounded to whole percent, HTML in pixels:
 * 72 to the inch on a Mac, 96 on Windows.
 */
function wordSize(img: HTMLImageElement, { size }: CopiedImage): Size | null {
  if (!size) return null;
  const [width, height] = ["width", "height"].map((name) => Number(img.getAttribute(name)));
  const exact = [EMU_PER_INCH / 72, EMU_PER_INCH / 96]
    .map((px) => ({ width: width * px, height: height * px }))
    .find((s) => near(s.width, size.width) && near(s.height, size.height));
  return exact ?? size;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.05 * b;

/**
 * Adds the pictures inside pasted HTML to the document, so that it can be pasted.
 * `copied` has those that Word gives apart from the HTML, one for each.
 */
export async function adoptPictures(
  html: string,
  room: Size,
  copied: CopiedImage[] = [],
): Promise<Adopted> {
  const dom = new DOMParser().parseFromString(html, "text/html");
  const result: Adopted = { html, missing: 0, error: null };
  const pictures = foreign(dom);
  // Drawings are in the HTML only. Without a match for each, pictures could be mixed up.
  const matching = copied.length === pictures.length ? copied : [];
  for (const [i, img] of pictures.entries()) {
    let word = matching[i];
    const blob = word ? word.data : dataUrlToBlob(img.getAttribute("src") ?? "");
    if (!blob) {
      result.missing++;
      img.remove();
      continue;
    }
    try {
      let file = blob;
      if (word?.size && isTurned(word.turn)) {
        const drawn = await drawTurned(blob, word.size, word.crop, word.turn);
        file = drawn.blob;
        word = { ...word, size: drawn.size, crop: NO_CROP };
      }
      const added = await addPicture(file);
      const own = copiedAttrs(img);
      const given = word ? wordSize(img, word) : own;
      const size = fitted(given ?? htmlSize(img, added), room);
      const crop = word ? validCrop(word.crop) : (own?.crop ?? null);
      const float = word ? null : (own?.float ?? null);
      const attrs: ImageAttrs = { id: added.id, ...size, crop, float, xml: null };
      img.dataset.image = JSON.stringify(attrs);
      img.dataset.token = ownToken();
    } catch (error) {
      result.error = error;
      img.remove();
    }
  }
  result.html = dom.documentElement.outerHTML;
  return result;
}

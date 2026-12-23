import { DOMSerializer, type Schema } from "@tiptap/pm/model";
import type { ShapeText } from "../../../ipc/types";
import { docxToContent } from "../docxToContent";
import { cssText } from "../cssProps";
import { markersIn } from "../extensions/lists";
import { loadImage } from "../images/media";

/** The text of a box, with the same look as text in the editor. It cannot be edited. */
export function textOf({ blocks }: ShapeText, schema: Schema): HTMLElement {
  const text = document.createElement("div");
  text.className = "doc-content";
  const doc = schema.nodeFromJSON(docxToContent({ blocks }));
  text.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));

  const paragraphs = text.querySelectorAll<HTMLElement>("p");
  const numbers = markersIn(doc);
  let index = 0;
  doc.descendants((node, pos) => {
    if (node.type.name !== "paragraph") return true;
    const paragraph = paragraphs[index++];
    const marker = numbers.find((m) => m.pos === pos);
    if (marker && paragraph) {
      paragraph.dataset.marker = marker.text;
      paragraph.style.cssText += `; ${cssText(marker.css)}`;
    }
    if (node.childCount === 0 && paragraph) {
      const end = document.createElement("br");
      end.className = "ProseMirror-trailingBreak";
      paragraph.replaceChildren(end);
    }
    return false;
  });
  for (const img of text.querySelectorAll<HTMLImageElement>("img[data-image]")) {
    const { id } = JSON.parse(img.dataset.image!) as { id: string };
    // Without its data, the box still shows the text.
    if (!img.getAttribute("src")) loadImage(id).then((url) => (img.src = url), () => img.remove());
  }
  // Only for the clipboard.
  for (const el of text.querySelectorAll("[data-token], [data-image], [data-p]")) {
    for (const name of ["data-token", "data-image", "data-p"]) el.removeAttribute(name);
  }
  return text;
}

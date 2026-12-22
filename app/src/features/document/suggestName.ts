import type { DocxDocument } from "../../ipc/types";
import { vi } from "../../shared/i18n/vi";
import { inlineText } from "../../shared/document/text";

const MAX_LENGTH = 60;

/** File name for a document that has none: its first line, without illegal characters. */
export function suggestName(doc: DocxDocument): string {
  for (const block of doc.blocks) {
    if (block.type !== "paragraph") continue;
    const name = block.content
      .map(inlineText)
      .join("")
      // Characters Windows does not allow in file names, and control characters.
      .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
      .replace(/\s+/g, " ")
      .slice(0, MAX_LENGTH)
      .replace(/^[. ]+|[. ]+$/g, "");
    if (name) return name;
  }
  return vi.document.untitled;
}

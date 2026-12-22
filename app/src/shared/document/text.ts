import type { DocxInline } from "../../ipc/types";

/** Text of a piece of a paragraph. Pictures have none. */
export const inlineText = (inline: DocxInline) => (inline.type === "image" ? "" : inline.text);

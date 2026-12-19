import type { JSONContent } from "@tiptap/react";
import type { DocxBlock, DocxInline, ParagraphProps } from "../../ipc/types";
import { present, runProps } from "./runProps";

function inlines(nodes: JSONContent[] | undefined): DocxInline[] {
  const out: DocxInline[] = [];
  let lastKey = "";
  for (const node of nodes ?? []) {
    if (node.type === "opaqueInline") {
      const { kind, xml, text } = node.attrs as { kind: never; xml: string; text: string };
      out.push({ type: "opaque", kind, xml, text });
      lastKey = "";
      continue;
    }
    const text = node.type === "hardBreak" ? "\n" : (node.text ?? "");
    const props = runProps(node.marks);
    const key = JSON.stringify(Object.entries(props).sort());
    const last = out[out.length - 1];
    if (last?.type === "text" && lastKey === key) last.text += text;
    else out.push({ type: "text", text, props });
    lastKey = key;
  }
  return out;
}

/** Converts editor JSON back into the blocks of the document model. */
export function contentToBlocks(content: JSONContent): DocxBlock[] {
  return (content.content ?? []).map((node): DocxBlock => {
    if (node.type === "opaqueBlock") {
      const { kind, xml, preview } = node.attrs as {
        kind: never;
        xml: string;
        preview: string[][];
      };
      return { type: "opaque", kind, xml, preview };
    }
    return {
      type: "paragraph",
      props: present<ParagraphProps>(node.attrs),
      content: inlines(node.content),
    };
  });
}

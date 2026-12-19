import type { JSONContent } from "@tiptap/react";
import type { DocxBlock, DocxDocument, DocxInline } from "../../ipc/types";
import { marksFor } from "./runProps";

function inlineToNodes(inline: DocxInline): JSONContent[] {
  if (inline.type === "opaque") {
    const { kind, xml, text } = inline;
    return [{ type: "opaqueInline", attrs: { kind, xml, text } }];
  }
  const marks = marksFor(inline.props);
  return inline.text.split("\n").flatMap((line, i) => {
    const nodes: JSONContent[] = [];
    if (i > 0) nodes.push({ type: "hardBreak", marks });
    if (line !== "") nodes.push({ type: "text", text: line, marks });
    return nodes;
  });
}

function blockToNode(block: DocxBlock): JSONContent {
  if (block.type === "opaque") {
    const { kind, xml, preview } = block;
    return { type: "opaqueBlock", attrs: { kind, xml, preview } };
  }
  const { extra, ...attrs } = block.props;
  return {
    type: "paragraph",
    attrs: { ...attrs, extra: extra?.length ? extra : null },
    content: block.content.flatMap(inlineToNodes),
  };
}

/** Converts the document model from Rust into editor JSON. */
export function docxToContent(doc: Pick<DocxDocument, "blocks">): JSONContent {
  const content = doc.blocks.map(blockToNode);
  return {
    type: "doc",
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

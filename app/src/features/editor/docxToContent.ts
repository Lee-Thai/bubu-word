import type { JSONContent } from "@tiptap/react";
import type { DocxBlock, DocxDocument, DocxInline, DocxTable } from "../../ipc/types";
import { marksFor } from "./runProps";

function inlineToNodes(inline: DocxInline): JSONContent[] {
  if (inline.type === "opaque") {
    const { kind, xml, text } = inline;
    return [{ type: "opaqueInline", attrs: { kind, xml, text } }];
  }
  if (inline.type === "image") {
    const { type, ...attrs } = inline;
    return [{ type, attrs }];
  }
  const marks = marksFor(inline.props);
  return inline.text.split("\n").flatMap((line, i) => {
    const nodes: JSONContent[] = [];
    if (i > 0) nodes.push({ type: "hardBreak", marks });
    if (line !== "") nodes.push({ type: "text", text: line, marks });
    return nodes;
  });
}

function tableToNode({ props, grid, rows }: DocxTable): JSONContent {
  return {
    type: "table",
    attrs: { ...props, grid },
    content: rows.map(({ height, extra, cells }) => ({
      type: "tableRow",
      attrs: { height, extra },
      content: cells.map(({ props: { colSpan, rowSpan, ...rest }, blocks }) => ({
        type: "tableCell",
        attrs: { ...rest, colspan: colSpan, rowspan: rowSpan },
        content: blocks.map(blockToNode),
      })),
    })),
  };
}

function blockToNode(block: DocxBlock): JSONContent {
  if (block.type === "table") return tableToNode(block);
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

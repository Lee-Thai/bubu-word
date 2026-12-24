import type { JSONContent } from "@tiptap/react";
import type { DocxBlock, DocxDocument, DocxInline, DocxTable } from "../../ipc/types";
import { linkStyleId } from "../../shared/document/links";
import { marksFor } from "./runProps";

const BREAKS: Record<string, string> = { "\n": "hardBreak", "\f": "pageBreak" };

function marksOf({ props, link }: Extract<DocxInline, { type: "text" }>) {
  if (!link) return marksFor(props);
  // The style of links is kept with the link, so that both come and go together.
  const own = props.style !== undefined && props.style === linkStyleId();
  const { url = null, anchor = null, tooltip = null, extra = null } = link;
  const attrs = { url, anchor, tooltip, extra, charStyle: own ? props.style : null };
  return [{ type: "link", attrs }, ...marksFor(own ? { ...props, style: undefined } : props)];
}

function inlineToNodes(inline: DocxInline): JSONContent[] {
  if (inline.type === "opaque") {
    const { kind, xml, text, drawing } = inline;
    if (drawing) return [{ type: "drawing", attrs: { xml, drawing } }];
    return [{ type: "opaqueInline", attrs: { kind, xml, text } }];
  }
  if (inline.type === "image") {
    const { type, ...attrs } = inline;
    return [{ type, attrs }];
  }
  if (inline.type === "field") {
    const { code, text, props } = inline;
    return [{ type: "pageField", attrs: { code, text }, marks: marksFor(props) }];
  }
  const marks = marksOf(inline);
  return inline.text
    .split(/([\n\f])/)
    .filter((part) => part !== "")
    .map((part) =>
      part in BREAKS ? { type: BREAKS[part], marks } : { type: "text", text: part, marks },
    );
}

function tableToNode({ props, grid, rows }: DocxTable): JSONContent {
  return {
    type: "table",
    attrs: { ...props, grid },
    content: rows.map(({ cells, ...attrs }) => ({
      type: "tableRow",
      attrs,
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
    const { kind, xml, preview, section = null } = block;
    return { type: "opaqueBlock", attrs: { kind, xml, preview, section } };
  }
  if (block.type === "toc") {
    const { code, sdt = null, entries } = block;
    const lines = entries.map((entry) => blockToNode({ type: "paragraph", ...entry }));
    return { type: "toc", attrs: { code, sdt }, content: lines };
  }
  const { extra, ...attrs } = block.props;
  return {
    type: "paragraph",
    attrs: { ...attrs, extra: extra?.length ? extra : null },
    content: block.content.flatMap(inlineToNodes),
  };
}

/** Converts the document model from Rust, or the blocks of a header, into editor JSON. */
export function docxToContent(
  doc: Pick<DocxDocument, "blocks"> & Partial<Pick<DocxDocument, "page" | "headers">>,
): JSONContent {
  const content = doc.blocks.map(blockToNode);
  return {
    type: "doc",
    attrs: { page: doc.page ?? null, headers: doc.headers ?? null },
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

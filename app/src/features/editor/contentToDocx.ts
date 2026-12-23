import type { JSONContent } from "@tiptap/react";
import type {
  CellProps,
  DocxBlock,
  DocxDrawing,
  DocxImage,
  DocxInline,
  DocxLink,
  DocxTable,
  DocxTableCell,
  DocxTableRow,
  ParagraphProps,
  Section,
  TableProps,
} from "../../ipc/types";
import { present, runProps } from "./runProps";

const BREAKS: Record<string, string> = { hardBreak: "\n", pageBreak: "\f" };

function linkOf(marks: JSONContent["marks"]) {
  const mark = marks?.find((m) => m.type === "link");
  if (!mark) return null;
  const { charStyle, ...link } = present<DocxLink & { charStyle?: string }>(mark.attrs);
  return { charStyle, link };
}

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
    if (node.type === "drawing") {
      const { xml, drawing } = node.attrs as { xml: string; drawing: DocxDrawing };
      out.push({ type: "opaque", kind: "image", xml, text: "", drawing });
      lastKey = "";
      continue;
    }
    if (node.type === "image") {
      out.push({ type: "image", ...present<Omit<DocxImage, "type">>(node.attrs) });
      lastKey = "";
      continue;
    }
    if (node.type === "pageField") {
      const { code, text } = node.attrs as { code: string; text: string };
      out.push({ type: "field", code, text, props: runProps(node.marks) });
      lastKey = "";
      continue;
    }
    const text = BREAKS[node.type ?? ""] ?? node.text ?? "";
    const props = runProps(node.marks);
    const link = linkOf(node.marks);
    if (link?.charStyle) props.style ??= link.charStyle;
    const key = JSON.stringify([Object.entries(props).sort(), link]);
    const last = out[out.length - 1];
    if (last?.type === "text" && lastKey === key) last.text += text;
    else out.push({ type: "text", text, props, ...(link && { link: link.link }) });
    lastKey = key;
  }
  return out;
}

function tableCell({ attrs, content }: JSONContent): DocxTableCell {
  const { colspan, rowspan, colwidth: _, ...rest } = attrs!;
  const props = { ...present<CellProps>(rest), colSpan: colspan, rowSpan: rowspan };
  return { props, blocks: contentToBlocks({ content }) };
}

function table({ attrs, content }: JSONContent): DocxTable {
  const { grid, ...rest } = attrs!;
  const rows = (content ?? []).map(
    (row): DocxTableRow => ({
      ...present<Omit<DocxTableRow, "cells">>(row.attrs),
      cells: (row.content ?? []).map(tableCell),
    }),
  );
  return { type: "table", props: present<TableProps>(rest), grid, rows };
}

const paragraph = (node: JSONContent) => ({
  props: present<ParagraphProps>(node.attrs),
  content: inlines(node.content),
});

/** Converts editor JSON back into the blocks of the document model. */
export function contentToBlocks(content: JSONContent): DocxBlock[] {
  return (content.content ?? []).map((node): DocxBlock => {
    if (node.type === "opaqueBlock") {
      const { kind, xml, preview, section } = node.attrs as {
        kind: never;
        xml: string;
        preview: string[][];
        section: Section | null;
      };
      return { type: "opaque", kind, xml, preview, ...(section && { section }) };
    }
    if (node.type === "table") return table(node);
    if (node.type === "toc") {
      const { code, sdt } = node.attrs as { code: string; sdt: string | null };
      return { type: "toc", code, ...(sdt && { sdt }), entries: (node.content ?? []).map(paragraph) };
    }
    return { type: "paragraph", ...paragraph(node) };
  });
}

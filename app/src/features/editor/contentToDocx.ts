import type { JSONContent } from "@tiptap/react";
import type {
  CellProps,
  DocxBlock,
  DocxImage,
  DocxInline,
  DocxTable,
  DocxTableCell,
  DocxTableRow,
  ParagraphProps,
  TableProps,
} from "../../ipc/types";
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
    if (node.type === "image") {
      out.push({ type: "image", ...present<Omit<DocxImage, "type">>(node.attrs) });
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

function tableCell({ attrs, content }: JSONContent): DocxTableCell {
  const { colspan, rowspan, colwidth: _, ...rest } = attrs!;
  const props = { ...present<CellProps>(rest), colSpan: colspan, rowSpan: rowspan };
  return { props, blocks: contentToBlocks({ content }) };
}

function table({ attrs, content }: JSONContent): DocxTable {
  const { grid, ...rest } = attrs!;
  const rows = (content ?? []).map(
    (row): DocxTableRow => ({
      ...present<Pick<DocxTableRow, "height" | "extra">>(row.attrs),
      cells: (row.content ?? []).map(tableCell),
    }),
  );
  return { type: "table", props: present<TableProps>(rest), grid, rows };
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
    if (node.type === "table") return table(node);
    return {
      type: "paragraph",
      props: present<ParagraphProps>(node.attrs),
      content: inlines(node.content),
    };
  });
}

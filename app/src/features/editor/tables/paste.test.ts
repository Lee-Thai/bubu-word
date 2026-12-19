// @vitest-environment jsdom
import type { Editor } from "@tiptap/react";
import { CellSelection } from "@tiptap/pm/tables";
import { expect, it } from "vitest";
import type { DocxBlock, DocxTable } from "../../../ipc/types";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { openInEditor, testDocument, textBlock } from "../testing";
import { inlineText } from "../../../shared/document/text";

// jsdom has no clipboard. Pasting only needs an event to pass along.
globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;

const open = (...blocks: DocxBlock[]) => openInEditor(testDocument(blocks));
const tableOf = (blocks: DocxBlock[]) => blocks.find((b) => b.type === "table") as DocxTable;
const textOf = (block: DocxBlock) =>
  block.type === "paragraph" ? block.content.map(inlineText).join("") : "#";
const texts = (table: DocxTable) =>
  table.rows.map((row) => row.cells.map((cell) => cell.blocks.map(textOf).join("/")));

const WORD = '<html xmlns:w="urn:schemas-microsoft-com:office:word">';
const serialized = (editor: Editor) =>
  editor.view.serializeForClipboard(editor.state.selection.content()).dom.innerHTML;

it("pastes a table from Word with widths, spans, colors and lines", () => {
  const { editor, blocks } = open(textBlock(""));
  editor.view.pasteHTML(
    `${WORD}<table border=1 style='border-collapse:collapse;border:none'>
      <tr><td width=100 colspan=2 style='width:75pt;border:solid windowtext 1.0pt;background:#D9E2F3'><p align=center style='text-align:center'><b>Tiêu đề</b></p></td><td style='width:50pt;vertical-align:middle'><p>c</p></td></tr>
      <tr><td><p>1</p></td><td><p>a</p><p>b</p></td><td><p></p></td></tr></table></html>`,
  );
  const table = tableOf(blocks());
  expect(texts(table)).toEqual([["Tiêu đề", "c"], ["1", "a/b", ""]]);
  expect(table.grid).toEqual([750, 750, 1000]);
  expect(table.props.style).toBe("LiBang");
  expect(table.rows[0].cells[0].props).toEqual({ colSpan: 2, rowSpan: 1, shading: "D9E2F3" });
  expect(table.rows[0].cells[1].props.vAlign).toBe("center");
  expect(table.rows[0].cells[0].blocks[0]).toMatchObject({ props: { align: "center" } });
});

it("keeps a borderless table from Word without lines, and gives others some", () => {
  const html = "<table style='border:none'><tr><td>CỘNG HÒA</td></tr></table>";
  const { editor, blocks } = open(textBlock(""));
  editor.view.pasteHTML(`${WORD}${html}</html>`);
  expect(tableOf(blocks()).props.style).toBeUndefined();
  editor.commands.setContent("<p></p>");
  editor.view.pasteHTML(html);
  expect(tableOf(blocks()).props.style).toBe("LiBang");
});

it("repairs uneven rows and keeps wide tables on the page", () => {
  const { editor, blocks } = open(textBlock(""));
  editor.view.pasteHTML(
    "<table><thead><tr><th width=2000>a</th><th width=1000>b</th></tr></thead><tbody><tr><td>c</td></tr></tbody></table>",
  );
  const table = tableOf(blocks());
  expect(texts(table)).toEqual([["a", "b"], ["c", ""]]);
  expect(table.grid.reduce((x, y) => x + y)).toBeLessThanOrEqual(9027);
});

it("copies its own tables with everything, but only inside the same document", () => {
  const source: DocxTable = {
    type: "table",
    props: { style: "LiBang", extra: ["<w:tblLook/>"] },
    grid: [1234, 2345],
    rows: [
      {
        extra: ["<w:cantSplit/>"],
        cells: ["a", "b"].map((text) => ({
          props: { colSpan: 1, rowSpan: 1, shading: "FFFF00", extra: ["<w:noWrap/>"] },
          blocks: [textBlock(text)],
        })),
      },
    ],
  };
  const { editor, blocks } = open(source, textBlock("sau"));
  editor.commands.selectAll();
  const html = serialized(editor);
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  editor.view.pasteHTML(html);
  const tables = blocks().filter((b) => b.type === "table");
  expect(tables).toEqual([source, source]);

  useDocumentInfo.setState({ token: "another" });
  editor.commands.setContent("<p></p>");
  editor.view.pasteHTML(html);
  const foreign = tableOf(blocks());
  expect(JSON.stringify(foreign)).not.toContain("<w:");
  expect(texts(foreign)).toEqual([["a", "b"]]);
  expect(foreign.rows[0].cells[0].props.shading).toBe("FFFF00");
});

it("pastes cells over cells", () => {
  const cell = (text: string) => ({
    props: { colSpan: 1, rowSpan: 1 },
    blocks: [textBlock(text)],
  });
  const table: DocxTable = {
    type: "table",
    props: {},
    grid: [1000, 1000],
    rows: [{ cells: [cell("a"), cell("b")] }, { cells: [cell("c"), cell("d")] }],
  };
  const { editor, blocks } = open(table, textBlock(""));
  const { doc, tr } = editor.state;
  editor.view.dispatch(tr.setSelection(CellSelection.create(doc, 2, 2 + doc.nodeAt(2)!.nodeSize)));
  const html = serialized(editor);
  // Into the first cell of the second row.
  editor.commands.setTextSelection(2 + doc.firstChild!.child(0).nodeSize + 2);
  editor.view.pasteHTML(html);
  expect(texts(tableOf(blocks()))).toEqual([["a", "b"], ["a", "b"]]);
});

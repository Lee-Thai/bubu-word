// @vitest-environment jsdom
import type { Editor } from "@tiptap/react";
import { CellSelection } from "@tiptap/pm/tables";
import { expect, it } from "vitest";
import type { DocxBlock, DocxParagraph, DocxTable } from "../../../ipc/types";
import { openInEditor, testDocument, textBlock } from "../testing";
import { inlineText } from "../../../shared/document/text";

// jsdom has no clipboard. Pasting only needs an event to pass along.
globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;

const bold = (text: string): DocxParagraph => ({
  type: "paragraph",
  props: { align: "center" },
  content: [{ type: "text", text, props: { bold: true } }],
});

const cell = (...blocks: DocxBlock[]) => ({ props: { colSpan: 1, rowSpan: 1 }, blocks });

const start = () =>
  openInEditor(
    testDocument([
      {
        type: "table",
        props: {},
        grid: [1000, 1000],
        rows: [
          { cells: [cell(bold("a"), textBlock("a2")), cell(textBlock("b"))] },
          { cells: [cell(textBlock("c")), cell(textBlock("d"))] },
        ],
      },
      textBlock("sau"),
    ]),
  );

const textOf = (block: DocxBlock) =>
  block.type === "paragraph" ? block.content.map(inlineText).join("") : "#";
const tableOf = (blocks: DocxBlock[]) => blocks[0] as DocxTable;
const texts = (blocks: DocxBlock[]) =>
  tableOf(blocks).rows.map((row) => row.cells.map((c) => c.blocks.map(textOf).join("/")));

function cells(editor: Editor): number[] {
  const found: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableCell") found.push(pos);
  });
  return found;
}

function select(editor: Editor, from: number, to: number) {
  const at = cells(editor);
  const { doc, tr } = editor.state;
  editor.view.dispatch(tr.setSelection(CellSelection.create(doc, at[from], at[to])));
}

function type(editor: Editor, text: string) {
  const { from, to } = editor.state.selection;
  const insert = () => editor.state.tr.insertText(text);
  const handled = editor.view.someProp("handleTextInput", (f) =>
    f(editor.view, from, to, text, insert),
  );
  if (!handled) editor.view.dispatch(insert());
}

const press = (editor: Editor, key: string) =>
  editor.view.someProp("handleKeyDown", (f) => f(editor.view, new KeyboardEvent("keydown", { key })));

it.each([[0, 3], [3, 0]])("types into the first selected cell only, %i to %i", (from, to) => {
  const { editor, blocks } = start();
  select(editor, from, to);
  type(editor, "X");
  type(editor, "Y");
  expect(texts(blocks())).toEqual([["XY", "b"], ["c", "d"]]);
  expect(tableOf(blocks()).rows[0].cells[0].blocks).toEqual([bold("XY")]);
  editor.commands.undo();
  expect(texts(blocks())[0]).toEqual(["a/a2", "b"]);
});

it("makes the first cell ready when an input method starts", () => {
  const { editor, blocks } = start();
  select(editor, 0, 1);
  const event = {} as CompositionEvent;
  editor.view.someProp("handleDOMEvents", (on) => on.compositionstart?.(editor.view, event));
  expect(editor.state.selection.empty).toBe(true);
  type(editor, "ế");
  expect(texts(blocks())[0]).toEqual(["ế", "b"]);
});

it("starts a new line in the first selected cell on Enter", () => {
  const { editor, blocks } = start();
  select(editor, 0, 1);
  press(editor, "Enter");
  expect(texts(blocks())).toEqual([["/", "b"], ["c", "d"]]);
});

it("empties cells with Delete and keeps their alignment", () => {
  const { editor, blocks } = start();
  select(editor, 0, 1);
  press(editor, "Delete");
  expect(texts(blocks())).toEqual([["", ""], ["c", "d"]]);
  const [first] = tableOf(blocks()).rows[0].cells;
  expect(first.blocks[0]).toMatchObject({ props: { align: "center" } });
  expect(editor.state.selection).toBeInstanceOf(CellSelection);
});

it("removes whole rows and columns with Backspace, and only empties other cells", () => {
  const { editor, blocks } = start();
  select(editor, 0, 0);
  press(editor, "Backspace");
  expect(texts(blocks())).toEqual([["", "b"], ["c", "d"]]);
  select(editor, 0, 2);
  press(editor, "Backspace");
  expect(texts(blocks())).toEqual([["b"], ["d"]]);
  expect(tableOf(blocks()).grid).toEqual([1000]);
  // Both steps were quick, so they are undone together.
  editor.commands.undo();
  select(editor, 2, 3);
  press(editor, "Backspace");
  expect(texts(blocks())).toEqual([["a/a2", "b"]]);
});

it("puts the cursor after pasted cells, so typing on keeps them", () => {
  const { editor, blocks } = start();
  select(editor, 0, 1);
  const { dom } = editor.view.serializeForClipboard(editor.state.selection.content());
  editor.commands.setTextSelection(cells(editor)[2] + 2);
  editor.view.pasteHTML(dom.innerHTML);
  type(editor, "!");
  expect(texts(blocks())).toEqual([["a/a2", "b"], ["a/a2", "b!"]]);
});

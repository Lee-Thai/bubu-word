// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { DocxBlock, DocxParagraph, RunProps } from "../../ipc/types";
import { formatOf } from "../../shared/document/currentFormat";
import { openInEditor, testDocument, textBlock } from "./testing";

const para = (block: DocxBlock) => block as DocxParagraph;
const run = (text: string, props: RunProps): DocxBlock => ({
  type: "paragraph",
  props: {},
  content: [{ type: "text", text, props }],
});
const open = (...blocks: DocxBlock[]) => openInEditor(testDocument(blocks));

describe("paragraph mark", () => {
  it("sizes list numbers with the whole paragraph, not with part of it", () => {
    const { editor, blocks } = open(textBlock("Một"), textBlock("Hai"));
    editor.commands.selectAll();
    editor.commands.toggleDocList("decimal");
    editor.commands.setRunStyle({ size: 48 });
    editor.commands.setTextSelection({ from: 7, to: 9 });
    editor.commands.setRunStyle({ size: 20 });
    expect(blocks().map((b) => para(b).props.mark?.size)).toEqual([48, 48]);
    expect(editor.view.dom.querySelector("p")!.getAttribute("style")).toContain(
      "--marker-font-size: 24pt",
    );
  });

  it("formats empty lines inside a selection", () => {
    const { editor, blocks } = open(textBlock("Một"), textBlock(""), textBlock("Hai"));
    editor.commands.selectAll();
    editor.chain().setRunStyle({ size: 28 }).toggleCharacter("bold").toggleUnderline().run();
    expect(para(blocks()[1]).props.mark).toEqual({ size: 28, bold: true, underline: "single" });
    editor.chain().toggleCharacter("bold").toggleUnderline().run();
    expect(para(blocks()[1]).props.mark).toEqual({ size: 28 });
  });

  it("remembers formatting chosen on an empty line", () => {
    const { editor, blocks } = open(textBlock(""), textBlock("Hai"));
    editor.commands.setTextSelection(1);
    editor.commands.toggleCharacter("bold");
    editor.commands.setRunStyle({ size: 28 });
    editor.commands.setParagraphProps({ align: "center" });
    editor.commands.setTextSelection(4);
    expect(formatOf(editor).bold).toBe(false);
    editor.commands.setTextSelection(1);
    expect(formatOf(editor)).toMatchObject({ bold: true, size: 28 });
    editor.view.dispatch(editor.state.tr.insertText("x"));
    expect(para(blocks()[0]).content[0]).toMatchObject({ props: { bold: true, size: 28 } });
  });

  it("undoes and redoes formatting of an empty line", () => {
    const { editor, blocks } = open(textBlock(""));
    editor.commands.setTextSelection(1);
    editor.commands.toggleCharacter("bold");
    const bold = blocks();
    editor.commands.undo();
    expect(blocks()).toEqual([textBlock("")]);
    editor.commands.redo();
    expect(blocks()).toEqual(bold);
  });

  it("clears formatting of an empty line", () => {
    const { editor, blocks } = open(textBlock(""));
    editor.commands.setTextSelection(1);
    editor.commands.toggleCharacter("bold");
    editor.commands.clearFormatting();
    expect(formatOf(editor).bold).toBe(false);
    expect(blocks()).toEqual([textBlock("")]);
  });
});

describe("applying a style", () => {
  it("drops formatting that covers most of the paragraph", () => {
    const { editor, blocks } = open(run("Điều 1", { size: 24, font: "Times", highlight: "yellow" }));
    editor.commands.setParagraphStyle("u1");
    expect(para(blocks()[0]).content[0]).toMatchObject({ props: { highlight: "yellow" } });
    expect(formatOf(editor)).toMatchObject({ size: 32, font: "Arial", bold: true });
  });

  it("keeps an emphasized word", () => {
    const { editor, blocks } = open({
      type: "paragraph",
      props: {},
      content: [
        { type: "text", text: "Nội dung quan ", props: {} },
        { type: "text", text: "trọng", props: { italic: true, color: "FF0000" } },
      ],
    });
    const before = para(blocks()[0]).content;
    editor.commands.setParagraphStyle("Quote");
    expect(para(blocks()[0]).content).toEqual(before);
  });
});

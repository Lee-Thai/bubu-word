// @vitest-environment jsdom
import { NodeSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import type { DocxBlock, DocxParagraph, ParagraphBorders, ParagraphProps } from "../../ipc/types";
import { cssText, paragraphCss } from "./cssProps";
import { openInEditor, testDocument, textBlock } from "./testing";

const line = { style: "single", size: 6, space: 1 };
const LINE: ParagraphBorders = { bottom: line, between: line };
const RULE: DocxBlock = { type: "paragraph", props: { borders: LINE }, content: [] };
const styled = (text: string, props: ParagraphProps): DocxParagraph => ({
  ...(textBlock(text) as DocxParagraph),
  props,
});

const open = (...blocks: DocxBlock[]) => openInEditor(testDocument(blocks));
const type = (editor: ReturnType<typeof open>["editor"], text: string) =>
  editor.view.dispatch(editor.state.tr.insertText(text));

describe("page breaks", () => {
  it("come back as they were", () => {
    const blocks = [textBlock("a\fb\n\f"), textBlock("\f")];
    const { editor, blocks: saved } = open(...blocks);
    expect(saved()).toEqual(blocks);
    expect(editor.view.dom.querySelectorAll(".page-break")).toHaveLength(3);
  });

  it("split the paragraph and let typing go on", () => {
    const { editor, blocks } = open(textBlock("mộthai"));
    editor.commands.setTextSelection(4);
    editor.commands.insertPageBreak();
    type(editor, "x");
    expect(blocks()).toEqual([textBlock("một\f"), textBlock("xhai")]);
    editor.commands.undo();
    editor.commands.undo();
    expect(blocks()).toEqual([textBlock("mộthai")]);
  });

  it("stand alone before a paragraph", () => {
    const heading = styled("Mục", { style: "u1" });
    const { editor, blocks } = open(heading);
    editor.commands.setTextSelection(1);
    editor.commands.insertPageBreak();
    type(editor, "x");
    expect(blocks()).toEqual([textBlock("\f"), styled("xMục", { style: "u1" })]);
  });

  it("are followed by normal text after a heading", () => {
    const { editor, blocks } = open(styled("Mục", { style: "u1" }));
    editor.commands.setTextSelection(4);
    editor.commands.insertPageBreak();
    type(editor, "x");
    expect(blocks()).toEqual([styled("Mục\f", { style: "u1" }), textBlock("x")]);
  });

  it("never replace what is selected", () => {
    const { editor } = open(textBlock("một"), textBlock("hai"));
    editor.commands.selectAll();
    editor.commands.insertPageBreak();
    expect(editor.view.dom.textContent).toContain("mộthai");
  });

  it("do not go into tables", () => {
    const { editor } = open(textBlock("a"));
    editor.commands.insertTable(2, 2);
    expect(editor.commands.insertPageBreak()).toBe(false);
  });

  it("are deleted like a character", () => {
    const { editor, blocks } = open(textBlock("a\fb"));
    editor.commands.setTextSelection(3);
    editor.commands.deleteRange({ from: 2, to: 3 });
    expect(blocks()).toEqual([textBlock("ab")]);
  });
});

describe("horizontal lines", () => {
  it("are put behind, before and inside of text", () => {
    for (const [at, expected] of [
      [1, [RULE, textBlock("xabc")]],
      [2, [textBlock("a"), RULE, textBlock("xbc")]],
      [4, [textBlock("abc"), RULE, textBlock("x")]],
    ] as const) {
      const { editor, blocks } = open(textBlock("abc"));
      editor.commands.setTextSelection(at);
      editor.commands.insertHorizontalLine();
      type(editor, "x");
      expect(blocks()).toEqual(expected);
    }
  });

  it("use the paragraph that follows", () => {
    const { editor, blocks } = open(textBlock("abc"), textBlock("d"));
    editor.commands.setTextSelection(4);
    editor.commands.insertHorizontalLine();
    type(editor, "x");
    expect(blocks()).toEqual([textBlock("abc"), RULE, textBlock("xd")]);
  });

  it("work in an empty document and in a cell", () => {
    const { editor, blocks } = open(textBlock(""));
    editor.commands.insertHorizontalLine();
    expect(blocks()).toEqual([RULE, textBlock("")]);
    editor.commands.insertTable(1, 1);
    expect(editor.commands.insertHorizontalLine()).toBe(true);
    expect(() => editor.state.doc.check()).not.toThrow();
  });

  it("all show when there are several in a row", () => {
    const { editor, blocks } = open(textBlock("a"));
    editor.commands.setTextSelection(2);
    for (let i = 0; i < 3; i++) editor.commands.insertHorizontalLine();
    expect(blocks()).toEqual([textBlock("a"), RULE, RULE, RULE, textBlock("")]);
    const rules = [...editor.view.dom.querySelectorAll("p")].slice(1, 4);
    expect(rules.map((p) => p.className)).toEqual([
      "joins-next", "joins-previous joins-next", "joins-previous",
    ]);
    // What editor.css draws under a paragraph that joins the next one.
    for (const p of rules) expect(p.getAttribute("style")).toContain("--border-between: 0.75pt");
  });

  it("go away with backspace before their paragraph does", () => {
    const { editor, blocks } = open(textBlock("a"), RULE);
    editor.commands.setTextSelection(4);
    editor.commands.keyboardShortcut("Backspace");
    expect(blocks()).toEqual([textBlock("a"), textBlock("")]);
  });

  it("are joined when neighbors have the same", () => {
    const boxed = styled("a", { borders: LINE });
    const { editor } = open(boxed, boxed, textBlock("b"), boxed);
    const classes = [...editor.view.dom.querySelectorAll("p")].map((p) => p.className);
    expect(classes).toEqual(["joins-next", "joins-previous", "", ""]);
  });

  it("stay inside of the spacing", () => {
    const css = cssText(
      paragraphCss({ spaceAfter: 120, borders: { ...LINE, top: { style: "nil", size: 0, space: 0 } } }),
    );
    expect(css).toContain("--space-after: 8px");
    expect(css).toContain("padding-bottom: calc(var(--space-after, 0px) + 1.75pt)");
    expect(css).toContain("--border-bottom: 0.75pt solid currentColor");
    expect(css).not.toContain("--border-top");
  });
});

describe("special characters", () => {
  it("take the formatting at the cursor and come in rows", () => {
    const bold: DocxBlock = {
      type: "paragraph", props: {}, content: [{ type: "text", text: "a", props: { bold: true } }],
    };
    const { editor, blocks } = open(bold);
    editor.commands.setTextSelection(2);
    editor.commands.insertCharacter("§");
    editor.commands.insertCharacter("☐");
    expect(blocks()).toMatchObject([{ content: [{ text: "a§☐", props: { bold: true } }] }]);
  });

  it("use formatting chosen before typing, and replace selected text", () => {
    const { editor, blocks } = open(textBlock("abc"));
    editor.commands.setTextSelection(4);
    editor.commands.toggleBold();
    editor.commands.insertCharacter("€");
    editor.commands.insertCharacter("₫");
    expect(blocks()).toMatchObject([
      { content: [{ text: "abc" }, { text: "€₫", props: { bold: true } }] },
    ]);
    editor.commands.setTextSelection({ from: 1, to: 4 });
    editor.commands.insertCharacter("→");
    expect(editor.getText()).toBe("→€₫");
  });

  it("go behind a selected picture", () => {
    const image = { type: "image" as const, id: "word/media/a.png", width: 9525, height: 9525 };
    const { editor, blocks } = open({ type: "paragraph", props: {}, content: [image] });
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 1)),
    );
    editor.commands.insertCharacter("©");
    expect(blocks()).toMatchObject([{ content: [image, { text: "©" }] }]);
  });
});

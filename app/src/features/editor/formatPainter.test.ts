// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { DocxBlock, ParagraphProps, RunProps } from "../../ipc/types";
import { useFormatPainter } from "../../shared/state/painter";
import { readFormat } from "./extensions/formatPainter";
import { openInEditor, testDocument } from "./testing";

const block = (text: string, run: RunProps = {}, props: ParagraphProps = {}): DocxBlock => ({
  type: "paragraph",
  props,
  content: text ? [{ type: "text", text, props: run }] : [],
});

/** Picks the formatting of one selection and applies it to another. */
function paint(blocks: DocxBlock[], from: [number, number?], to: [number, number?]) {
  const opened = openInEditor(testDocument(blocks));
  const { editor } = opened;
  const select = ([a, b = a]: [number, number?]) =>
    editor.commands.setTextSelection({ from: a, to: b });
  select(from);
  const format = readFormat(editor.state);
  select(to);
  editor.commands.applyFormat(format);
  return opened;
}

const RED: RunProps = { bold: true, color: "FF0000", size: 40 };

beforeEach(() => useFormatPainter.getState().stop());

describe("format painter", () => {
  it("only takes the text from a part of a paragraph", () => {
    const { blocks } = paint([block("mẫu chữ", RED, { align: "center" }), block("một hai ba")], [1, 4], [14, 17]);
    expect(blocks()[1]).toEqual({
      type: "paragraph",
      props: {},
      content: [
        { type: "text", text: "một ", props: {} },
        { type: "text", text: "hai", props: RED },
        { type: "text", text: " ba", props: {} },
      ],
    });
  });

  it("paints the word and the paragraph under the cursor", () => {
    const props: ParagraphProps = { align: "center", tabs: [{ pos: 900, align: "left" }] };
    const { blocks, editor } = paint([block("mẫu", RED, props), block("một Tiếng ba")], [2], [12]);
    expect(blocks()[1]).toMatchObject({
      props,
      content: [{ text: "một ", props: {} }, { text: "Tiếng", props: RED }, { text: " ba" }],
    });
    editor.commands.undo();
    expect(blocks()[1]).toEqual(block("một Tiếng ba"));
  });

  it("removes what the sample does not have", () => {
    const old: RunProps = { ...RED, italic: true, underline: "single", highlight: "yellow" };
    const { blocks } = paint([block("mẫu"), block("chữ", old, { align: "right" })], [1, 4], [6, 9]);
    expect(blocks()[1]).toEqual(block("chữ"));
  });

  it("makes text look like a heading without its style", () => {
    const { blocks } = paint([block("Tiêu đề", {}, { style: "u1" }), block("một hai")], [1, 4], [10, 13]);
    expect(blocks()[1]).toMatchObject({
      props: {},
      content: [{ text: "một", props: { bold: true, size: 32 } }, { text: " hai" }],
    });
  });

  it("copies a heading as its style", () => {
    const { blocks } = paint([block("Tiêu đề", {}, { style: "u1" }), block("một", RED)], [3], [10, 13]);
    expect(blocks()[1]).toEqual(block("một", {}, { style: "u1" }));
  });

  it("switches off what the style of the target has", () => {
    const { blocks } = paint([block("thường"), block("Tiêu đề", {}, { style: "u1" })], [2, 4], [10, 12]);
    expect(blocks()[1]).toMatchObject({
      props: { style: "u1" },
      content: [{ text: "T" }, { text: "iê", props: { bold: false, size: 24 } }, { text: "u đề" }],
    });
  });

  it("covers empty lines and several paragraphs", () => {
    const { blocks } = paint([block("mẫu", RED, { align: "center" }), block("a"), block(""), block("b")], [2], [6, 12]);
    expect(blocks().slice(1)).toEqual([
      block("a", RED, { align: "center", mark: RED }),
      block("", {}, { align: "center", mark: RED }),
      block("b", RED, { align: "center", mark: RED }),
    ]);
  });

  it("stops with Escape", () => {
    const { editor } = openInEditor(testDocument([block("a")]));
    editor.commands.pickFormat(true);
    expect(useFormatPainter.getState()).toMatchObject({ keep: true, format: { run: { size: 24 } } });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(useFormatPainter.getState().format).toBeNull();
  });
});

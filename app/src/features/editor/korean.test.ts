// @vitest-environment jsdom
import { expect, it } from "vitest";
import type { DocxBlock, RunProps } from "../../ipc/types";
import { composeHangul } from "../../shared/document/hangul";
import { useFormatPainter } from "../../shared/state/painter";
import { styleSheet } from "./styleSheet";
import { openInEditor, testDocument, textBlock } from "./testing";

// jsdom has no clipboard events, which the paste helpers of the editor create.
globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;

const block = (props: RunProps): DocxBlock => ({
  type: "paragraph",
  props: {},
  content: [{ type: "text", text: "한글", props }],
});
const propsOf = (b: DocxBlock) =>
  b.type === "paragraph" && b.content[0].type === "text" ? b.content[0].props : null;
const styleOf = (root: HTMLElement) =>
  root.querySelector("p span")!.getAttribute("style")!.replace(/"/g, "");
const apart = (text: string) => text.normalize("NFD");

it("keeps the font of Korean text through an edit", () => {
  const props = { font: "Arial", fontAsian: "Malgun Gothic" };
  const { editor, blocks } = openInEditor(testDocument([block(props)]));
  editor.commands.insertContentAt(3, "어");
  editor.commands.selectAll();
  editor.commands.setRunStyle({ size: 30 });
  expect(propsOf(blocks()[0])).toEqual({ ...props, size: 30 });
  expect(styleOf(editor.view.dom)).toContain("Arial, Malgun Gothic, Times New Roman, serif");
});

it("takes the Latin font from the style if there is only a Korean one", () => {
  const { editor } = openInEditor(testDocument([block({ fontAsian: "Batang" })]));
  expect(styleOf(editor.view.dom)).toContain("var(--font-latin, Times New Roman), Batang");
  const [style] = testDocument([]).styles;
  expect(styleSheet([style], [])).toContain('--font-latin: "Arial"');
});

it("uses a picked font for all characters", () => {
  const { editor, blocks } = openInEditor(testDocument([block({ font: "Arial", fontAsian: "Batang" })]));
  editor.commands.selectAll();
  editor.commands.setRunStyle({ font: "Gulim" });
  expect(propsOf(blocks()[0])).toEqual({ font: "Gulim", fontAsian: "Gulim" });
  editor.commands.undo();
  expect(propsOf(blocks()[0])).toEqual({ font: "Arial", fontAsian: "Batang" });
});

it("paints the Korean font too", () => {
  const props = { font: "Times New Roman", fontAsian: "Batang" };
  const { editor, blocks } = openInEditor(testDocument([block(props), textBlock("다른")]));
  editor.commands.setTextSelection({ from: 1, to: 3 });
  editor.commands.pickFormat(false);
  const { format } = useFormatPainter.getState();
  editor.commands.setTextSelection({ from: 5, to: 7 });
  editor.commands.applyFormat(format!);
  expect(propsOf(blocks()[1])).toEqual(props);
});

it("joins pasted letters into syllables, and leaves Vietnamese alone", () => {
  expect(composeHangul(apart("분해된 한글"))).toBe("분해된 한글");
  expect(composeHangul(`가\u11a8`)).toBe("각");
  expect(composeHangul(apart("ế"))).toBe(apart("ế"));
  const { editor, blocks } = openInEditor(testDocument([textBlock("")]));
  editor.view.pasteText(apart("한글"));
  editor.view.pasteHTML(`<p>${apart("분해")}</p>`);
  expect(JSON.stringify(blocks())).toContain("한글분해");
});

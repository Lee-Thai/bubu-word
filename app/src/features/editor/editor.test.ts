// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { DocxBlock, DocxParagraph } from "../../ipc/types";
import { formatOf } from "../../shared/document/currentFormat";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { flattenPastedHtml } from "./pasteHtml";
import { openInEditor, testDocument, textBlock } from "./testing";

const RICH: DocxBlock[] = [
  {
    type: "paragraph",
    props: {
      style: "u1", align: "center", indentLeft: 720, indentFirst: -360, spaceBefore: 120,
      line: { value: 360, rule: "auto" }, list: { numId: 3, level: 1 },
      extra: ["<w:keepNext/>"],
    },
    content: [
      {
        type: "text",
        text: "Điều 1\tNội dung\ndòng hai",
        props: {
          bold: true, italic: false, underline: "double", font: "Arial", size: 26,
          color: "FF0000", highlight: "yellow", shading: "12AB34", vertAlign: "super", style: "Strong",
          extra: ["<w:caps/>"],
        },
      },
      { type: "opaque", kind: "image", xml: "<w:r><w:drawing/></w:r>", text: "" },
      { type: "text", text: " thường", props: {} },
    ],
  },
  { type: "opaque", kind: "table", xml: "<w:tbl/>", preview: [["STT", "Giá trị"]] },
  textBlock(""),
];

const props = (block: DocxBlock) => (block as DocxParagraph).props;
const runsOf = (block: DocxBlock) => (block as DocxParagraph).content;

describe("document conversion", () => {
  it("returns the same blocks after a trip through the editor", () => {
    expect(openInEditor(testDocument(RICH)).blocks()).toEqual(RICH);
  });

  it("keeps formatting and raw XML when copied inside the document", () => {
    const { editor, blocks } = openInEditor(testDocument(RICH));
    const html = editor.getHTML();
    editor.commands.setContent(html, {
      errorOnInvalidContent: false,
      // ProseMirror does the same when pasting its own clipboard data.
      parseOptions: { preserveWhitespace: true },
    });
    expect(blocks()).toEqual(RICH);
  });

  it("drops raw XML that comes from another document", () => {
    const html = openInEditor(testDocument(RICH)).editor.getHTML();
    const { editor, blocks } = openInEditor(testDocument([textBlock("")]));
    editor.commands.setContent(html, {
      errorOnInvalidContent: false,
      // ProseMirror does the same when pasting its own clipboard data.
      parseOptions: { preserveWhitespace: true },
    });
    expect(JSON.stringify(blocks())).not.toContain("<w:");
  });
});

describe("character formatting", () => {
  it("switches off bold that comes from the style", () => {
    const heading = { ...(textBlock("HỢP ĐỒNG") as DocxParagraph), props: { style: "u1" } };
    const { editor, blocks } = openInEditor(testDocument([heading]));
    editor.commands.selectAll();
    expect(formatOf(editor).bold).toBe(true);
    editor.commands.toggleCharacter("bold");
    expect(formatOf(editor).bold).toBe(false);
    expect(runsOf(blocks()[0])[0]).toMatchObject({ props: { bold: false } });
    editor.commands.toggleCharacter("bold");
    expect(runsOf(blocks()[0])[0]).toEqual({ type: "text", text: "HỢP ĐỒNG", props: {} });
  });

  it("switches bold for headings and plain text selected together", () => {
    const title: DocxBlock = {
      type: "paragraph", props: {}, content: [{ type: "text", text: "HỢP ĐỒNG", props: { bold: true, size: 32 } }],
    };
    const heading = { ...(textBlock("Điều 1") as DocxParagraph), props: { style: "u1" } };
    const table: DocxBlock = {
      type: "table", props: {}, grid: [3000],
      rows: [{ cells: [{ props: { colSpan: 1, rowSpan: 1 }, blocks: [heading] }] }],
    };
    const start = [title, heading, textBlock("thân bài"), textBlock(""), table, textBlock("cuối")];
    const { editor, blocks } = openInEditor(testDocument(start));
    const bold = (all: DocxBlock[]): unknown[] =>
      all.flatMap((b) =>
        b.type === "table"
          ? bold(b.rows[0].cells[0].blocks)
          : runsOf(b).map((r) => (r as { props: { bold?: boolean } }).props.bold));
    editor.commands.selectAll();
    editor.commands.toggleCharacter("bold");
    expect(bold(blocks())).toEqual([undefined, false, undefined, false, undefined]);
    expect(runsOf(blocks()[0])[0]).toMatchObject({ props: { size: 32 } });
    expect(props(blocks()[1]).mark).toEqual({ bold: false });
    editor.commands.toggleCharacter("bold");
    expect(bold(blocks())).toEqual([true, undefined, true, undefined, true]);
    expect(props(blocks()[1]).mark).toBeUndefined();
    editor.commands.undo();
    editor.commands.undo();
    expect(blocks()).toEqual(start);
  });

  it("switches bold for a part of a paragraph only", () => {
    const { editor, blocks } = openInEditor(testDocument([textBlock("một hai ba")]));
    editor.commands.setTextSelection({ from: 5, to: 8 });
    editor.commands.toggleCharacter("bold");
    expect(runsOf(blocks()[0]).map((r) => (r as { text: string }).text)).toEqual(["một ", "hai", " ba"]);
    editor.commands.toggleCharacter("bold");
    expect(blocks()).toEqual([textBlock("một hai ba")]);
  });

  it("combines font, size and color without losing any", () => {
    const { editor, blocks } = openInEditor(testDocument([textBlock("Bên A")]));
    editor.commands.selectAll();
    editor.commands.setRunStyle({ font: "Times New Roman" });
    editor.commands.setRunStyle({ size: 28 });
    editor.commands.setRunStyle({ color: "1D4ED8" });
    expect(runsOf(blocks()[0])[0]).toMatchObject({
      props: { font: "Times New Roman", size: 28, color: "1D4ED8" },
    });
    editor.commands.clearFormatting();
    expect(blocks()).toEqual([textBlock("Bên A")]);
  });
});

describe("lists", () => {
  const items = () => openInEditor(testDocument(["Một", "Hai", "Ba"].map(textBlock)));
  const markers = (root: HTMLElement) =>
    [...root.querySelectorAll("p")].map((p) => p.getAttribute("data-marker"));

  it("numbers, indents and removes items", () => {
    const { editor, blocks } = items();
    editor.commands.selectAll();
    editor.commands.toggleDocList("decimal");
    expect(markers(editor.view.dom)).toEqual(["1.", "2.", "3."]);
    editor.commands.setTextSelection(7);
    editor.commands.changeIndent(1);
    expect(markers(editor.view.dom)).toEqual(["1.", "a)", "2."]);
    expect(props(blocks()[1]).list?.level).toBe(1);
    editor.commands.selectAll();
    editor.commands.toggleDocList("decimal");
    expect(blocks().map(props)).toEqual([{}, {}, {}]);
  });

  it("continues the list above and starts a new one elsewhere", () => {
    const { editor, blocks } = items();
    editor.commands.setTextSelection(1);
    editor.commands.toggleDocList("decimal");
    editor.commands.setTextSelection(7);
    editor.commands.toggleDocList("decimal");
    expect(props(blocks()[0]).list).toEqual(props(blocks()[1]).list);
    editor.commands.setTextSelection(12);
    editor.commands.toggleDocList("bullet");
    expect(props(blocks()[2]).list?.numId).not.toBe(props(blocks()[0]).list?.numId);
    expect(useDocumentInfo.getState().numbering).toHaveLength(2);
  });
});

describe("pasting", () => {
  it("flattens headings and nested lists from other apps", () => {
    const { editor, blocks } = openInEditor(testDocument([textBlock("")]));
    editor.commands.setContent(
      flattenPastedHtml(
        "<h1>Tiêu đề</h1><ol><li>Một<ul><li><p>Con</p></li></ul></li><li>Hai</li></ol>",
      ),
    );
    const all = blocks().map(props);
    expect(all[0].style).toBe("u1");
    expect(all.slice(1).map((p) => p.list?.level)).toEqual([0, 1, 0]);
  });
});

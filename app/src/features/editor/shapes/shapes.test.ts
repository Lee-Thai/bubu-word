// @vitest-environment jsdom
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it, vi } from "vitest";
import type { DocxBlock, DocxDrawing, DocxParagraph, DocxShape } from "../../../ipc/types";
import { floatOf } from "../floats/box";
import { orderBeyond } from "../floats/move";
import { blankLines } from "../pages/breaks";
import { openInEditor, testDocument } from "../testing";

vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => [[0, 0]] }));

const PX = 9525;
const stroke = { color: "FF0000", width: PX, dash: "solid" as const, startArrow: false, endArrow: false };
const shape = (rest: Partial<DocxShape> = {}): DocxShape => ({
  kind: "line", x: 0, y: 0, width: 100 * PX, height: 0, rotation: 0, stroke, ...rest,
});
const float: DocxDrawing["float"] = {
  behind: false, order: 7,
  x: { from: "margin", offset: 0, align: "center" }, y: { from: "paragraph", offset: 5 * PX },
};
const drawing = (rest: Partial<DocxDrawing> = {}): DocxDrawing => ({
  width: 100 * PX, height: 50 * PX, shapes: [shape()], ...rest,
});
const text = (value: string) => ({ type: "text" as const, text: value, props: {} });
const paragraph = (...content: DocxParagraph["content"]): DocxParagraph => ({
  type: "paragraph", props: {}, content,
});
const inText = (d: DocxDrawing) =>
  ({ type: "opaque", kind: "image", xml: "<w:r><w:pict/></w:r>", text: "", drawing: d }) as const;

function start(d: DocxDrawing, ...more: DocxBlock[]) {
  const opened = openInEditor(testDocument([paragraph(text("ab"), inText(d), text("cd")), ...more]));
  return { ...opened, dom: opened.editor.view.dom };
}

const box = (...blocks: DocxBlock[]) => shape({
  kind: "rect", height: 50 * PX, fill: "FFFFFF",
  text: { blocks, insets: [10 * PX, 5 * PX, 10 * PX, 5 * PX], anchor: "center" },
});

it("comes back as it was", () => {
  const d = drawing({ float, shapes: [shape(), box(paragraph(text("Số: 01")))] });
  const { blocks, dom } = start(d);
  expect((blocks()[0] as DocxParagraph).content[1]).toEqual(inText(d));
  expect(dom.textContent).not.toContain("[Hình ảnh]");
});

describe("looks", () => {
  it("draws lines from end to end, with arrows", () => {
    const line = shape({ x: 100 * PX, width: -100 * PX, height: 20 * PX, stroke: { ...stroke, dash: "dash", endArrow: true } });
    const { dom } = start(drawing({ shapes: [line] }));
    const el = dom.querySelector<HTMLElement>(".shape")!;
    expect([el.style.left, el.style.width]).toEqual(["0px", "100px"]);
    const drawn = el.querySelectorAll("line")[1];
    expect([drawn.getAttribute("x1"), drawn.getAttribute("y1")]).toEqual(["100", "0"]);
    expect(drawn.getAttribute("stroke")).toBe("#FF0000");
    expect(drawn.getAttribute("stroke-dasharray")).toBe("4 3");
    expect(el.querySelector("polygon")!.getAttribute("points")).toMatch(/^0,20 /);
  });

  it("shows text of boxes with its formatting, numbers and empty lines", () => {
    const doc = testDocument([]);
    doc.numbering = [{
      numId: 3, abstractId: 3, restart: false, added: false,
      levels: [{ format: "decimal", text: "Điều %1.", start: 1, indentLeft: 0, indentFirst: 0 }],
    }];
    doc.blocks = [paragraph(inText(drawing({
      shapes: [box(
        { ...paragraph({ type: "text", text: "Đậm", props: { bold: true } }), props: { align: "center" } },
        paragraph(),
        { ...paragraph(text("Một")), props: { list: { numId: 3, level: 0 } } },
      )],
    })))];
    const { editor } = openInEditor(doc);
    const area = editor.view.dom.querySelector<HTMLElement>(".shape-text")!;
    expect(area.classList).toContain("center");
    expect(area.style.padding).toBe("5px 10px");
    const [first, second, third] = area.querySelectorAll("p");
    expect(first.querySelector("strong")!.textContent).toBe("Đậm");
    expect(first.style.textAlign).toBe("center");
    expect(second.firstElementChild!.tagName).toBe("BR");
    expect(third.dataset.marker).toBe("Điều 1.");
  });
});

describe("editing", () => {
  it("is deleted when selected, and typing goes behind it", () => {
    const { editor, blocks } = start(drawing({ float }));
    const { view } = editor;
    const select = () => view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 3)));
    select();
    expect(editor.view.dom.querySelector(".doc-shape")!.classList).toContain("selected");
    view.someProp("handleTextInput", (handle) => handle(view, 3, 4, "x", () => view.state.tr));
    expect((blocks()[0] as DocxParagraph).content).toHaveLength(3);
    expect(view.state.doc.textContent).toBe("abxcd");
    select();
    editor.commands.deleteSelection();
    expect((blocks()[0] as DocxParagraph).content).toEqual([text("abxcd")]);
    editor.commands.undo();
    expect((blocks()[0] as DocxParagraph).content).toHaveLength(3);
  });

  it("does not change the formatting of text that is typed next to it", () => {
    const large = { type: "text" as const, text: "Tự do", props: { size: 28, bold: true } };
    const type = (block: DocxParagraph, pos: number) => {
      const { editor, blocks } = openInEditor(testDocument([block]));
      const { view } = editor;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
      view.dispatch(view.state.tr.insertText("x"));
      return (blocks()[0] as DocxParagraph).content.filter((inline) => inline.type === "text");
    };
    const line = inText(drawing({ float }));
    expect(type(paragraph(large, line), 7)).toEqual([large, { ...large, text: "x" }]);
    expect(type(paragraph(line, large), 2)).toEqual([{ ...large, text: "xTự do" }]);
    const alone = { ...paragraph(line), props: { mark: { size: 28 } } } as DocxParagraph;
    expect(type(alone, 2)).toEqual([{ type: "text", text: "x", props: { size: 28 } }]);
  });

  it("is skipped by the cursor when it takes no room in the text", () => {
    const { editor } = start(drawing({ float }));
    const { view } = editor;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 4)));
    const event = new KeyboardEvent("keydown", { key: "Backspace" });
    view.someProp("handleKeyDown", (handle) => handle(view, event));
    expect(view.state.selection.from).toBe(3);
  });

  it("counts as a free picture for lines and for the order", () => {
    const { editor } = start(drawing({ float }), paragraph(inText(drawing({ float }))));
    const { doc } = editor.state;
    expect(floatOf(doc.firstChild!.child(1))!.float.order).toBe(7);
    expect(blankLines(doc.child(1))).toEqual([1]);
    expect(orderBeyond(doc, "top")).toBe(7 + 1024);
    expect(floatOf(start(drawing()).editor.state.doc.firstChild!.child(1))).toBeNull();
  });
});

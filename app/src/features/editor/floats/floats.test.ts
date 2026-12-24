// @vitest-environment jsdom
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it, vi } from "vitest";
import type { Floating } from "../../../ipc/layout";
import type { DocxBlock, DocxImage, DocxParagraph, FloatPlace } from "../../../ipc/types";
import { imageFormat } from "../../../shared/document/images";
import { copyOf } from "../pages/tableParts";
import { textAreas } from "../pages/textAreas";
import { copyOfRegion } from "../regions/copies";
import { openInEditor, testDocument } from "../testing";
import { arrangeFloats } from "./arrange";
import { floatViewOf } from "./box";
import { cornerShift, moveFloat, shifted } from "./move";
import { setPaper } from "./paper";
import { validFloat } from "./valid";

// jsdom has none.
Range.prototype.getBoundingClientRect = () => new DOMRect();

const asked: Floating[][] = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: { floats: Floating[] }) => {
    if (command !== "place_floats") return new Uint8Array([1]).buffer;
    asked.push(args.floats);
    return args.floats.map((_, i) => [100 + i, 200]);
  },
}));

const PX = 9525;
const place = (rest: Partial<FloatPlace> = {}): FloatPlace => ({
  behind: false,
  order: 1000,
  x: { from: "column", offset: 10 * PX },
  y: { from: "paragraph", offset: 20 * PX },
  ...rest,
});
const picture = (rest: Partial<DocxImage> = {}): DocxImage => ({
  type: "image", id: "word/media/image1.png", width: 100 * PX, height: 50 * PX, ...rest,
});
const text = (value: string) => ({ type: "text" as const, text: value, props: {} });
const paragraph = (...content: DocxParagraph["content"]): DocxParagraph => ({
  type: "paragraph", props: {}, content,
});

function start(...blocks: DocxBlock[]) {
  const opened = openInEditor(testDocument(blocks));
  const { view } = opened.editor;
  const images = () => opened.blocks().map((block) =>
    (block as DocxParagraph).content.filter((i): i is DocxImage => i.type === "image"));
  const press = (key: string, rest: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, ...rest });
    return !!view.someProp("handleKeyDown", (handle) => handle(view, event));
  };
  return { ...opened, view, images, press };
}

const rect = (left: number, top: number, width: number, height: number) => () =>
  new DOMRect(left, top, width, height);

/** Two paragraphs on two pages: 794 × 1000 px each, margins of 96 px, no zoom. */
function laidOut(...blocks: DocxBlock[]) {
  const opened = start(...blocks);
  const { view } = opened;
  const page = document.createElement("div");
  page.className = "page";
  page.style.width = "794px";
  page.append(view.dom);
  page.getBoundingClientRect = rect(0, 0, 794, 2010);
  view.dom.getBoundingClientRect = rect(0, 0, 794, 2010);
  Object.defineProperty(view.dom, "offsetWidth", { value: 794 });
  const boxes = [0, 1010].map((top, i) => ({
    top, bottom: top + 1000, textTop: top + 96, textBottom: top + 904,
    left: 0, right: 794, textLeft: 96, textRight: 698,
    section: 0, number: i + 1, pages: "default" as const,
  }));
  setPaper(view, () => ({
    boxes, starts: boxes.map((b) => b.textTop),
  }));
  view.dom.querySelectorAll("p").forEach((p, i) => {
    p.getBoundingClientRect = rect(96, i === 0 ? 96 : 1106, 602, 20);
  });
  return opened;
}

it("gives free pictures back unchanged, next to pictures in the text", () => {
  const behind = place({ behind: true, x: { from: "margin", offset: 0, align: "right" } });
  const all = [text("a"), picture({ float: behind, xml: "<w:r/>" }), text("b"), picture()];
  const { blocks, view } = start(paragraph(...all));
  expect((blocks()[0] as DocxParagraph).content).toEqual(all);
  expect(view.dom.querySelectorAll(".float-anchor > .doc-image.floating")).toHaveLength(1);
  expect(view.dom.querySelectorAll(".doc-image")).toHaveLength(2);
});

describe("placing", () => {
  it("puts a picture in front of the text, behind it, and into it again", () => {
    const { editor, images } = start(paragraph(text("a"), picture()));
    editor.commands.setNodeSelection(2);
    editor.commands.placeImage("front");
    expect(images()[0][0].float).toMatchObject({ behind: false });
    expect(imageFormat(editor.state)?.placement).toBe("front");
    const { order } = images()[0][0].float!;

    editor.commands.placeImage("behind");
    expect(images()[0][0].float).toMatchObject({ behind: true, order });
    expect(editor.view.dom.querySelector(".floating")!.classList).toContain("selected");

    editor.commands.placeImage("inline");
    expect(images()[0][0]).toEqual(picture());
    expect(editor.view.dom.querySelector(".float-anchor")).toBeNull();

  });

  it("does nothing without a picture", () => {
    const { editor } = start(paragraph(text("a")));
    expect(editor.commands.placeImage("front")).toBe(false);
    expect(editor.commands.alignFloat("left")).toBe(false);
    expect(editor.commands.restackImage("top")).toBe(false);
  });

  it("aligns between the margins and changes what covers what", () => {
    const { editor, images } = start(
      paragraph(picture({ float: place({ order: 5 }) }), picture({ float: place({ order: 9000 }) })),
    );
    editor.commands.setNodeSelection(1);
    editor.commands.alignFloat("center");
    expect(images()[0][0].float!.x).toEqual({ from: "margin", offset: 0, align: "center" });
    expect(imageFormat(editor.state)?.align).toBe("center");
    editor.commands.restackImage("top");
    expect(images()[0][0].float!.order).toBeGreaterThan(9000);
    editor.commands.restackImage("bottom");
    expect(images()[0][0].float!.order).toBeLessThan(9000);
    expect(images()[0][0].float!.order).toBeGreaterThanOrEqual(0);
  });
});

describe("on the pages", () => {
  it("asks for the places with what is around the text, and draws from the lowest up", async () => {
    asked.length = 0;
    const { view } = laidOut(
      paragraph(text("a"), picture({ float: place({ order: 9 }) })),
      paragraph(text("b"), picture({ float: place({ order: 3 }) }), picture({ float: place({ behind: true }) })),
    );
    view.dom.querySelectorAll(".float-anchor").forEach((anchor, i) => {
      anchor.getBoundingClientRect = rect(110, i === 0 ? 98 : 1108, 0, 16);
    });
    const placed = await arrangeFloats(view);
    expect(asked.at(-1)!.map(({ around }) => [around.paragraph, around.page.top, around.odd]))
      .toEqual([[96, 0, true], [1106, 1010, false], [1106, 1010, false]]);
    expect(asked.at(-1)![0]).toMatchObject({ width: 100, height: 50, around: { text: { left: 96 }, cell: null } });
    expect(placed!.map(({ left, page }) => [left, page])).toEqual([[102, 1], [101, 1], [100, 0]]);
    const boxes = [...view.dom.querySelectorAll<HTMLElement>(".floating")];
    expect(boxes.map((box) => box.style.zIndex)).toEqual(["3", "2", "-1"]);
    expect(boxes[0].style.left).toBe("-10px");
    expect(boxes.every((box) => box.style.visibility === "")).toBe(true);
  });

  it("moves a picture to the text on another page", () => {
    const { view, images, editor } = laidOut(
      paragraph(text("a"), picture({ float: place() })), paragraph(text("b")),
    );
    moveFloat(view, 2, 300, 1206, true);
    expect(images().map((list) => list.length)).toEqual([0, 1]);
    expect(images()[1][0].float).toMatchObject({
      x: { from: "column", offset: 204 * PX }, y: { from: "paragraph", offset: 100 * PX },
    });
    expect(view.state.selection).toBeInstanceOf(NodeSelection);
    editor.commands.undo();
    expect(images().map((list) => list.length)).toEqual([1, 0]);
  });

  it("does not follow text that moved to the next page and still covers the end of this one", () => {
    const { view, images } = laidOut(
      paragraph(text("a"), picture({ float: place() })), paragraph(text("b")),
    );
    view.dom.querySelectorAll("p")[1].getBoundingClientRect = rect(96, 116, 602, 1010);
    moveFloat(view, 2, 300, 500, true);
    expect(images().map((list) => list.length)).toEqual([1, 0]);
    expect(images()[0][0].float!.y).toEqual({ from: "paragraph", offset: 404 * PX });
  });

  it("keeps half of a picture on the paper", () => {
    const { view, images } = laidOut(paragraph(text("a"), picture({ float: place() })));
    moveFloat(view, 2, -5000, -5000, true);
    expect(images()[0][0].float).toMatchObject({
      x: { offset: (-50 - 96) * PX }, y: { offset: (-25 - 96) * PX },
    });
  });

  it.each([[10, 200, "x"], [690, 200, "y"], [10, 400, "b"], [10, 100, "a"]])(
    "belongs to the text next to it, or the closest cell of a table: %i, %i",
    (x, y, expected) => {
      const cell = (value: string) => ({
        props: {}, colSpan: 1, rowSpan: 1, blocks: [paragraph(text(value))],
      });
      const table = {
        type: "table", props: {}, columns: [4500, 4500],
        rows: [{ props: {}, cells: [cell("x"), cell("y")] }],
      } as unknown as DocxBlock;
      const { view } = laidOut(
        paragraph(text("a"), picture({ float: place() })), table, paragraph(text("b")),
      );
      const put = (selector: string, ...box: [number, number, number, number]) => {
        view.dom.querySelector(selector)!.getBoundingClientRect = rect(...box);
      };
      put("table", 96, 120, 600, 200);
      put("td:nth-child(1)", 96, 120, 300, 200);
      put("td:nth-child(2)", 396, 120, 300, 200);
      const tops = [96, 120, 120, 320];
      view.dom.querySelectorAll("p").forEach((p, i) => {
        p.getBoundingClientRect = rect(i === 2 ? 396 : 96, tops[i], 300, 20);
      });
      moveFloat(view, 2, x, y, true);
      expect(view.dom.querySelector(".float-anchor")!.closest("p")!.textContent).toBe(expected);
    },
  );

  it("moves with the arrow keys, step by step", () => {
    const { view, images, press, editor } = laidOut(paragraph(text("a"), picture({ float: place() })));
    editor.commands.setNodeSelection(2);
    floatViewOf(view.nodeDOM(2))!.at = { x: 106, y: 116 };
    expect(press("ArrowRight")).toBe(true);
    expect(press("ArrowRight")).toBe(true);
    expect(press("ArrowDown", { shiftKey: true })).toBe(true);
    expect(images()[0][0].float).toMatchObject({ x: { offset: 12 * PX }, y: { offset: 30 * PX } });
  });
});

it("keeps the other corner in place while resizing", () => {
  const shift = cornerShift({ width: 100, height: 50 }, { width: 80, height: 40 }, "nw");
  expect(shift).toEqual({ x: 20, y: 10 });
  expect(cornerShift({ width: 100, height: 50 }, { width: 80, height: 40 }, "se")).toEqual({ x: 0, y: 0 });
  const right = place({ x: { from: "margin", offset: 0, align: "right" } });
  expect(shifted(right, shift)).toEqual({ ...right, y: { from: "paragraph", offset: 20 * PX + 10 } });
});

describe("keys next to the place of a picture in the text", () => {
  const between = () => start(paragraph(text("ab"), picture({ float: place() }), text("cd")));
  const caret = (view: ReturnType<typeof between>["view"], anchor: number, head = anchor) =>
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, head)));

  it("goes past it", () => {
    const { view, press } = between();
    for (const [key, from, to] of [["Backspace", 4, 3], ["ArrowLeft", 4, 3], ["Delete", 3, 4], ["ArrowRight", 3, 4]] as const) {
      caret(view, from);
      press(key);
      expect([key, view.state.selection.head]).toEqual([key, to]);
    }
    caret(view, 5, 4);
    press("ArrowLeft", { shiftKey: true });
    expect([view.state.selection.anchor, view.state.selection.head]).toEqual([5, 3]);
  });

  it("deletes it when it is selected", () => {
    const { editor, press, images } = between();
    editor.commands.setNodeSelection(3);
    press("Backspace");
    expect(images()[0]).toHaveLength(0);
  });
});

it("takes only places from the clipboard that a file can hold", () => {
  const float = place({ behind: true });
  expect(validFloat(float)).toEqual(float);
  const wrong = [
    null, {}, { ...float, order: -1 }, { ...float, order: "1" },
    { ...float, x: { from: "elsewhere", offset: 0 } },
    { ...float, x: { from: "line", offset: 0 } },
    { ...float, y: { from: "column", offset: 0 } },
    { ...float, y: { from: "page", offset: 2 ** 40 } },
    { ...float, y: { from: "page", offset: 0, align: "left" } },
  ];
  for (const value of wrong) expect(validFloat(value as never)).toBeNull();
});

it("copies tables without free pictures and headers with them", () => {
  const { view } = start(paragraph(text("a"), picture({ float: place() })));
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 2)));
  expect(copyOf(view.dom).querySelectorAll(".float-anchor")).toHaveLength(1);
  expect(copyOf(view.dom).querySelectorAll(".doc-image")).toHaveLength(0);
  document.body.innerHTML = '<div class="region" data-region="header" data-pages="default" data-owner="1"></div>';
  const content = document.createElement("div");
  content.className = "doc-content";
  content.append(view.dom.cloneNode(true));
  document.body.firstElementChild!.append(content);
  const region = copyOfRegion("header", "default", 1)!;
  expect(region.querySelectorAll(".doc-image")).toHaveLength(1);
  expect(region.querySelectorAll(".selected")).toHaveLength(0);
});

it("shows pictures outside of the text", () => {
  const box = { left: 0, right: 794, top: 0, bottom: 1000, textTop: 96, textBottom: 904 } as never;
  const pages = [{ start: 0, end: 500, header: 0, cuts: [] }] as never;
  const float = { left: 10, top: 20, right: 60, bottom: 70 };
  const gone = { left: 10, top: 20, right: 60, bottom: 20 };
  const path = textAreas({ pages, boxes: [box] }, [float, gone]);
  expect(path).toContain("M2 12H68V78H2Z");
  expect(path.match(/M2 12/g)).toHaveLength(1);
});

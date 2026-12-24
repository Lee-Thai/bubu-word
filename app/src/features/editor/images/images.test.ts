// @vitest-environment jsdom
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocxBlock, DocxImage, DocxParagraph, DocxTable, FloatPlace } from "../../../ipc/types";
import { imageFormat } from "../../../shared/document/images";
import { inlineText } from "../../../shared/document/text";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { useErrorDialog } from "../../../shared/state/errorDialog";
import { openInEditor, testDocument, textBlock } from "../testing";
import { pictureType } from "./convert";
import { handlePicturePaste } from "./paste";

// jsdom has none, and `pasteHTML` makes one.
globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;

const added = { id: "word/media/bubu1.png", width: 2_000_000, height: 1_000_000 };
const replies: Record<string, unknown> = {};
const calls: string[] = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string) => {
    calls.push(command);
    const reply = replies[command];
    if (reply instanceof Error) throw { code: reply.message };
    return reply;
  },
}));

beforeEach(() => {
  calls.length = 0;
  Object.assign(replies, {
    add_image: added,
    image_size: [added.width, added.height],
    read_image: new Uint8Array([1, 2, 3]).buffer,
  });
  useErrorDialog.setState({ error: null });
});

const picture = (rest: Partial<DocxImage> = {}): DocxImage => ({
  type: "image",
  id: "word/media/image1.png",
  width: 900_000,
  height: 600_000,
  ...rest,
});

const paragraph = (...content: DocxParagraph["content"]): DocxParagraph => ({
  type: "paragraph",
  props: {},
  content,
});

const text = (value: string) => ({ type: "text" as const, text: value, props: {} });

function start(...blocks: DocxBlock[]) {
  const opened = openInEditor(testDocument(blocks));
  const { editor } = opened;
  const content = (index = 0) => (opened.blocks()[index] as DocxParagraph).content;
  const select = (pos: number) => editor.commands.setNodeSelection(pos);
  const shape = () => content().map((i) => (i.type === "image" ? "[ảnh]" : inlineText(i))).join("");
  return { ...opened, content, select, shape };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const blob = () => new Blob([new Uint8Array([1])]);

it("shows pictures and gives them back unchanged", () => {
  const crop = { left: 10_000, top: 0, right: 0, bottom: -500 };
  const all = [text("a"), picture({ crop, xml: "<w:r/>" }), text("b"), picture()];
  const { editor, content } = start(paragraph(...all));
  expect(content()).toEqual(all);
  expect(editor.view.dom.querySelectorAll(".doc-image")).toHaveLength(2);
});

describe("inserting", () => {
  it("puts the picture at the cursor, selected and within the margins", async () => {
    replies.add_image = { ...added, width: 20_000_000, height: 10_000_000 };
    const { editor, content, shape } = start(textBlock("trước sau"));
    editor.commands.setTextSelection(7);
    editor.commands.insertImages([blob()]);
    await settle();
    expect(shape()).toBe("trước [ảnh]sau");
    const image = content()[1] as DocxImage;
    expect(image).toEqual({ type: "image", id: added.id, width: 5_731_510, height: 2_865_755 });
    expect(imageFormat(editor.state)).not.toBeNull();
    editor.commands.undo();
    expect(shape()).toBe("trước sau");
  });

  it("makes it fit into a table cell", async () => {
    const cell = { props: { colSpan: 1, rowSpan: 1 }, blocks: [textBlock("")] };
    const table: DocxTable = {
      type: "table",
      props: { style: "LiBang" },
      grid: [1216, 4000],
      rows: [{ cells: [cell, cell] }],
    };
    const { editor, blocks } = start(table, textBlock(""));
    editor.commands.setTextSelection(4);
    editor.commands.insertImages([blob()]);
    await settle();
    const inCell = (blocks()[0] as DocxTable).rows[0].cells[0].blocks[0] as DocxParagraph;
    expect((inCell.content[0] as DocxImage).width).toBe(1000 * 635);
  });

  it("goes behind a selected picture instead of replacing it", async () => {
    const { editor, select, shape } = start(paragraph(text("a"), picture(), text("b")));
    select(2);
    editor.commands.insertImages([blob(), blob()]);
    await settle();
    expect(shape()).toBe("a[ảnh][ảnh][ảnh]b");
  });

  it("tells about files that are not pictures", async () => {
    replies.add_image = new Error("imageFormat");
    const { editor, shape } = start(textBlock("a"));
    editor.commands.insertImages([blob()]);
    await settle();
    expect(shape()).toBe("a");
    expect(useErrorDialog.getState().error?.message).toMatch(/Không đọc được ảnh/);
  });
});

describe("with a selected picture", () => {
  const open = () => {
    const opened = start(paragraph(text("a"), picture({ xml: "<w:r/>" }), text("b")));
    opened.select(2);
    return opened;
  };
  const press = (editor: ReturnType<typeof open>["editor"], key: string) =>
    editor.view.someProp("handleKeyDown", (f) =>
      f(editor.view, new KeyboardEvent("keydown", { key })),
    );

  it("changes the size and keeps the rest", () => {
    const { editor, content } = open();
    editor.commands.setImageSize({ width: 450_000, height: 300_000 });
    expect(content()[1]).toEqual(picture({ width: 450_000, height: 300_000, xml: "<w:r/>" }));
    expect(imageFormat(editor.state)).toMatchObject({ width: 450_000 });
    editor.commands.undo();
    expect(content()[1]).toMatchObject({ width: 900_000 });
  });

  it("goes back to the natural size", async () => {
    const { editor, content } = open();
    editor.commands.resetImage();
    await settle();
    expect(content()[1]).toMatchObject({ width: added.width, height: added.height });
  });

  it("types and breaks the line behind it", () => {
    const { editor, shape, blocks, select } = open();
    editor.view.someProp("handleTextInput", (f) => f(editor.view, 2, 3, "x", () => editor.state.tr));
    expect(shape()).toBe("a[ảnh]xb");
    select(2);
    press(editor, "Enter");
    expect(shape()).toBe("a[ảnh]");
    expect(blocks()).toHaveLength(2);
  });

  it("turns on the copy command of the webview, which finds no text", () => {
    const { editor } = open();
    const asks = () => new Event("beforecopy", { bubbles: true, cancelable: true });
    expect(editor.view.dom.dispatchEvent(asks())).toBe(false);
    editor.commands.setTextSelection(1);
    expect(editor.view.dom.dispatchEvent(asks())).toBe(true);
  });

  it("is deleted by Backspace", () => {
    const { editor, shape } = open();
    press(editor, "Backspace");
    expect(shape()).toBe("ab");
  });

  it("crops until something else is selected or Escape is pressed", () => {
    const { editor } = open();
    const cropping = () => editor.view.dom.querySelector(".cropping") !== null;
    editor.commands.toggleImageCrop();
    expect(imageFormat(editor.state)?.cropping).toBe(true);
    expect(cropping()).toBe(true);
    editor.commands.setImageSize({ width: 450_000, height: 300_000 });
    expect(cropping()).toBe(true);
    press(editor, "Escape");
    expect(cropping()).toBe(false);
    expect(imageFormat(editor.state)).not.toBeNull();
    editor.commands.toggleImageCrop();
    editor.commands.setTextSelection(1);
    expect(cropping()).toBe(false);
  });

  it("is dragged by its handles", () => {
    const { editor, content } = open();
    const dom = editor.view.dom.querySelector<HTMLElement>(".doc-image")!;
    // Shown at twice its size: 1 pixel is 4762.5 EMU.
    dom.getBoundingClientRect = () => new DOMRect(0, 0, (900_000 / 9525) * 2, 0);
    const drag = (selector: string, x: number) => {
      const down = new MouseEvent("mousedown", { clientX: 10, clientY: 10 });
      dom.querySelector(selector)!.dispatchEvent(down);
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: 10 + x, clientY: 10 }));
      return () =>
        window.dispatchEvent(new MouseEvent("mouseup", { clientX: 10 + x, clientY: 10 }));
    };
    drag(".image-handles .e", 100)();
    expect(content()[1]).toMatchObject({ width: 1_376_250, height: 600_000 });
    expect(editor.state.selection).toBeInstanceOf(NodeSelection);

    const release = drag(".image-handles .e", 100);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    release();
    expect(content()[1]).toMatchObject({ width: 1_376_250 });
  });
});

describe("pasting", () => {
  const PNG = "data:image/png;base64,AQID";
  const paste = (view: Parameters<typeof handlePicturePaste>[0], html: string, files: File[] = []) =>
    handlePicturePaste(view, {
      clipboardData: { getData: (type: string) => (type === "text/html" ? html : ""), files },
    } as unknown as ClipboardEvent);
  const file = new File([new Uint8Array([1])], "a.png", { type: "image/png" });

  it("takes a picture copied alone, also from a web page", async () => {
    const { editor, shape } = start(textBlock(""));
    expect(paste(editor.view, "", [file])).toBe(true);
    await settle();
    expect(paste(editor.view, '<img src="https://x.test/a.png">', [file])).toBe(true);
    await settle();
    expect(shape()).toBe("[ảnh][ảnh]");
  });

  it("prefers text over a picture of it", () => {
    const { editor } = start(textBlock(""));
    expect(paste(editor.view, "<p>chữ</p>", [file])).toBe(false);
  });

  it("adds pictures inside HTML with the size given there", async () => {
    const { editor, content, shape } = start(textBlock(""));
    paste(editor.view, `<p>a<img src="${PNG}" width="100">b</p>`);
    await settle();
    expect(shape()).toBe("a[ảnh]b");
    expect(content()[1]).toMatchObject({ id: added.id, width: 952_500, height: 476_250 });
  });

  it("never follows links, and says so for pictures from Word", async () => {
    const { editor, shape } = start(textBlock(""));
    paste(editor.view, '<p>a<img src="https://x.test/a.png">b</p>');
    await settle();
    expect(shape()).toBe("ab");
    expect(useErrorDialog.getState().error).toBeNull();
    const word = 'xmlns:o="urn:schemas-microsoft-com:office:office"';
    paste(editor.view, `<html ${word}><p>c<img src="file:///a.png"></p></html>`);
    await settle();
    expect(useErrorDialog.getState().error).not.toBeNull();
    expect(calls).not.toContain("add_image");
  });

  it("takes the pixels when the paste button finds only a link", async () => {
    const pixels = new Uint8Array(12);
    new DataView(pixels.buffer).setUint32(0, 1, true);
    new DataView(pixels.buffer).setUint32(4, 1, true);
    replies.read_clipboard_image = pixels.buffer;
    vi.stubGlobal("ImageData", class {});
    const context = { putImageData: vi.fn() } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(blob()));
    const { editor, shape } = start(textBlock(""));
    editor.commands.pasteHtml('<img src="https://x.test/a.png">');
    await settle();
    expect(shape()).toBe("[ảnh]");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete replies.read_clipboard_image;
  });

  it("copies inside the document, and into another one without the raw XML", async () => {
    const crop = { left: 10_000, top: 0, right: 0, bottom: 0 };
    const first = start(paragraph(text("a"), picture({ crop, xml: "<w:r/>" })));
    await settle();
    first.editor.commands.selectAll();
    const { dom } = first.editor.view.serializeForClipboard(first.editor.state.selection.content());
    const html = dom.innerHTML;
    first.editor.commands.setTextSelection(1);
    first.editor.commands.pasteHtml(html);
    await settle();
    const images = first.blocks().flatMap((b) => (b as DocxParagraph).content.filter((i) => i.type === "image"));
    expect(images).toEqual([
      picture({ crop, xml: "<w:r/>" }),
      picture({ crop, xml: "<w:r/>" }),
    ]);

    const second = start(textBlock(""));
    paste(second.editor.view, html);
    await settle();
    expect(second.content().at(-1)).toEqual(picture({ id: added.id, crop }));
  });

  it("keeps the place of a free picture", async () => {
    const float: FloatPlace = {
      behind: true, order: 5,
      x: { from: "column", offset: 95_250 },
      y: { from: "page", offset: 0, align: "bottom" },
    };
    const { editor, blocks } = start(paragraph(text("a"), picture({ float }), text("b")));
    const pictures = (all: () => DocxBlock[]) =>
      all().flatMap((b) => (b as DocxParagraph).content.filter((i) => i.type === "image"));
    await settle();
    editor.commands.selectAll();
    const { dom } = editor.view.serializeForClipboard(editor.state.selection.content());
    const html = dom.innerHTML;
    editor.commands.setTextSelection(1);
    editor.commands.pasteHtml(html);
    await settle();
    expect(pictures(blocks).map((image) => image.float)).toEqual([float, float]);

    const second = start(textBlock(""));
    paste(second.editor.view, html);
    await settle();
    expect(pictures(second.blocks)).toMatchObject([{ id: added.id, float }]);
  });

  it("does not trust raw XML from elsewhere", async () => {
    const { editor, content } = start(textBlock(""));
    const attrs = JSON.stringify({ ...picture({ xml: "<evil/>" }), width: -5 });
    paste(editor.view, `<p><img src="${PNG}" data-image='${attrs}' data-token="x"></p>`);
    await settle();
    expect(content()[0]).toMatchObject({ width: added.width });
    expect(content()[0]).not.toHaveProperty("xml");
    expect(useDocumentInfo.getState().token).not.toBe("x");
  });
});

it("moves the cursor past a picture one step at a time", () => {
  const { editor } = start(paragraph(text("a"), picture()));
  editor.commands.setTextSelection(3);
  expect(editor.state.selection).toBeInstanceOf(TextSelection);
});

it("knows picture files by their content", () => {
  const type = (s: string) => pictureType(Uint8Array.from(s, (c) => c.charCodeAt(0)));
  expect(type("\x89PNG\r\n")).toBe("image/png");
  expect(type("\0\0\0\x18ftypheic")).toBe("image/heic");
  expect(type("RIFF\0\0\0\0WEBPVP8")).toBe("image/webp");
  expect(type("MM\0*")).toBe("image/tiff");
  expect(type("<svg xmlns=")).toBeNull();
  expect(type("")).toBeNull();
});

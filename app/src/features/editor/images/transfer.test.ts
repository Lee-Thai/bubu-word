// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocxImage, DocxParagraph } from "../../../ipc/types";
import { inlineText } from "../../../shared/document/text";
import { useErrorDialog } from "../../../shared/state/errorDialog";
import { openInEditor, testDocument, textBlock } from "../testing";
import { handlePicturePaste } from "./paste";

globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;

const replies: Record<string, unknown> = {};
let added = 0;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string) => {
    if (command === "add_image") {
      return { id: `word/media/bubu${++added}.png`, width: 6_096_000, height: 3_048_000 };
    }
    return replies[command];
  },
}));

beforeEach(() => {
  added = 0;
  for (const key of Object.keys(replies)) delete replies[key];
  replies.read_image = new ArrayBuffer(1);
  useErrorDialog.setState({ error: null });
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const error = () => useErrorDialog.getState().error?.message;

function start(text: string) {
  const { editor, blocks } = openInEditor(testDocument([textBlock(text)]));
  const content = () => (blocks() as DocxParagraph[]).flatMap((b) => b.content);
  const shape = () => content().map((i) => (i.type === "image" ? "[ảnh]" : inlineText(i))).join("");
  const images = () => content().filter((i): i is DocxImage => i.type === "image");
  return { editor, shape, images };
}

describe("text with pictures from Word", () => {
  const WORD = 'xmlns:o="urn:schemas-microsoft-com:office:office"';
  const img = (n: number, size = "") => `<img ${size} src="file:///x/clip_image00${n}.jpg">`;
  const page = (body: string) => `<html ${WORD}><body><p class=MsoNormal>${body}</p></body></html>`;

  function rtfReply(list: { size: unknown; crop: object; length: number }[]) {
    const json = new TextEncoder().encode(JSON.stringify(list));
    const length = list.reduce((sum, item) => sum + item.length, 0);
    const out = new Uint8Array(4 + json.length + length);
    new DataView(out.buffer).setUint32(0, json.length, true);
    out.set(json, 4);
    return out.buffer;
  }
  const turn = { degrees: 0, mirrorX: false, mirrorY: false };
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  // 120 points wide, rounded to whole percent by RTF.
  const first = { size: { width: 1_503_680, height: 751_840 }, crop: none, turn, length: 3 };
  const second = {
    size: { width: 1_137_920, height: 751_840 },
    crop: { ...none, left: 50_000 },
    turn,
    length: 2,
  };

  function paste(view: Parameters<typeof handlePicturePaste>[0], html: string) {
    const data = { getData: (type: string) => (type === "text/html" ? html : ""), files: [] };
    return handlePicturePaste(view, { clipboardData: data } as unknown as ClipboardEvent);
  }

  it("takes the pictures from the RTF, with size and crop", async () => {
    const html = page(`a${img(1, "width=120 height=60")}b${img(2, "width=90 height=60")}c`);
    replies.read_clipboard_rtf_images = rtfReply([first, second]);
    const { editor, shape, images } = start("");
    editor.commands.pasteHtml(html);
    await settle();
    expect(shape()).toBe("a[ảnh]b[ảnh]c");
    expect(images()).toEqual([
      { type: "image", id: "word/media/bubu1.png", width: 1_524_000, height: 762_000 },
      {
        type: "image",
        id: "word/media/bubu2.png",
        width: 1_143_000,
        height: 762_000,
        crop: { ...none, left: 50_000 },
      },
    ]);
    expect(error()).toBeUndefined();
  });

  it("reads the clipboard itself when the webview took the pictures out", async () => {
    replies.read_clipboard = { html: page(`a${img(1)}b`), text: "ab" };
    replies.read_clipboard_rtf_images = rtfReply([first]);
    const { editor, shape } = start("");
    expect(paste(editor.view, "<p class=MsoNormal>ab</p>")).toBe(true);
    await settle();
    expect(shape()).toBe("a[ảnh]b");
  });

  it("still pastes the text when the clipboard cannot be read", async () => {
    const { editor, shape } = start("");
    paste(editor.view, '<p class="MsoNormal">ab</p>');
    await settle();
    expect(shape()).toBe("ab");
  });

  it("never mixes up pictures when some have no match", async () => {
    replies.read_clipboard_rtf_images = rtfReply([first]);
    const { editor, shape } = start("");
    editor.commands.pasteHtml(page(`a${img(1)}b${img(2)}c`));
    await settle();
    expect(shape()).toBe("abc");
    expect(error()).toMatch(/sao chép riêng/);
  });

  it("keeps the others when one has a format that cannot be shown", async () => {
    replies.read_clipboard_rtf_images = rtfReply([{ ...first, length: 0 }, second]);
    const { editor, shape } = start("");
    editor.commands.pasteHtml(page(`a${img(1)}b${img(2)}c`));
    await settle();
    expect(shape()).toBe("ab[ảnh]c");
    expect(error()).toMatch(/sao chép riêng/);
  });
});

describe("dropping files", () => {
  const picture = (name: string, type = "image/png") => new File(["x"], name, { type });

  function dropOn(target: Element, files: File[], types = ["Files"]) {
    const event = new Event("drop", { bubbles: true, cancelable: true });
    const dataTransfer = { files, types, getData: () => "" };
    target.dispatchEvent(Object.assign(event, { dataTransfer, clientX: 0, clientY: 0 }));
    return event;
  }

  function open(pos: number) {
    const opened = start("trước sau");
    const { view } = opened.editor;
    document.body.append(view.dom);
    view.posAtCoords = () => ({ pos, inside: 0, affinity: 1 });
    return { ...opened, dom: view.dom };
  }

  it("puts every picture where it was dropped", async () => {
    const { dom, shape } = open(7);
    dropOn(dom, [picture("a.png"), picture("b.HEIC", "")]);
    await settle();
    expect(shape()).toBe("trước [ảnh][ảnh]sau");
  });

  it("does not move the page, though WebKit scrolls on focus", async () => {
    const { dom, shape } = open(7);
    const scroller = document.createElement("div");
    scroller.append(dom);
    document.body.append(scroller);
    scroller.scrollTop = 40;
    const focus = vi.spyOn(dom, "focus").mockImplementation(() => void (scroller.scrollTop = 0));
    dropOn(dom, [picture("a.png")]);
    expect(focus).toHaveBeenCalled();
    expect(scroller.scrollTop).toBe(40);
    await settle();
    expect(shape()).toBe("trước [ảnh]sau");
  });

  it("refuses other files and says so", async () => {
    const { dom, shape } = open(7);
    const event = dropOn(dom, [picture("a.docx", "application/zip")]);
    await settle();
    expect(event.defaultPrevented).toBe(true);
    expect(shape()).toBe("trước sau");
    expect(error()).toMatch(/Chỉ thả được file ảnh/);
  });

  it("does not let the webview open a file dropped beside the page", async () => {
    const { shape } = open(7);
    const event = dropOn(document.body, [picture("a.png")]);
    await settle();
    expect(event.defaultPrevented).toBe(true);
    expect(shape()).toBe("trước sau");
  });

  it("leaves text dragged inside the page alone", () => {
    open(7);
    expect(dropOn(document.body, [], ["text/plain"]).defaultPrevented).toBe(false);
  });
});

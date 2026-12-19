// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import type { DocxBlock, DocxParagraph } from "../../ipc/types";
import { openInEditor, testDocument, textBlock } from "./testing";
import { inlineText } from "../../shared/document/text";

// jsdom has no clipboard. Pasting only needs an event to pass along.
globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;

const open = (...blocks: DocxBlock[]) => openInEditor(testDocument(blocks));
const props = (block: DocxBlock) => (block as DocxParagraph).props;
const text = (block: DocxBlock) =>
  (block as DocxParagraph).content.map(inlineText).join("");

function press(editor: Editor, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  editor.view.someProp("handleKeyDown", (handle) => handle(editor.view, event));
}

describe("keys with everything selected", () => {
  it("indents on Tab and keeps the text", () => {
    const { editor, blocks } = open(textBlock("Một"), textBlock("Hai"));
    editor.commands.selectAll();
    press(editor, "Tab");
    expect(blocks().map(text)).toEqual(["Một", "Hai"]);
    expect(blocks().map((b) => props(b).indentLeft)).toEqual([720, 720]);
  });

  it("replaces the text on Enter", () => {
    const { editor, blocks } = open(textBlock("Một"), textBlock("Hai"));
    editor.commands.selectAll();
    press(editor, "Enter");
    expect(blocks()).toEqual([textBlock("")]);
  });
});

describe("clicking the page after using a button", () => {
  it("takes the focus and stays where it is, though WebKit scrolls", () => {
    const { editor } = open(textBlock("Một"), textBlock("Hai"));
    const page = editor.view.dom;
    const scroller = document.createElement("div");
    scroller.append(page);
    document.body.append(scroller);
    scroller.scrollTop = 40;
    const focus = vi.spyOn(page, "focus").mockImplementation(function (this: HTMLElement) {
      HTMLElement.prototype.focus.call(this);
      scroller.scrollTop = 500;
    });
    const event = { target: page } as unknown as MouseEvent;
    const click = () =>
      editor.view.someProp("handleDOMEvents", (on) => on.mousedown?.(editor.view, event));
    click();
    expect(document.activeElement).toBe(page);
    expect(scroller.scrollTop).toBe(40);
    click();
    expect(focus).toHaveBeenCalledTimes(1);
    scroller.remove();
  });
});

describe("pasting", () => {
  it("keeps blank lines and tabs of plain text", () => {
    const { editor, blocks } = open(textBlock("Đầu cuối"));
    editor.commands.setTextSelection(5);
    editor.view.pasteText("a\r\n\r\nb\tc ");
    expect(blocks().map(text)).toEqual(["Đầu a", "", "b\tc cuối"]);
  });

  it("gives pasted lines the formatting of their place", () => {
    const { editor, blocks } = open(textBlock("x"));
    editor.commands.selectAll();
    editor.chain().setRunStyle({ size: 28 }).toggleDocList("bullet").run();
    editor.commands.setTextSelection(2);
    editor.view.pasteText("a\nb");
    expect(blocks().map(text)).toEqual(["xa", "b"]);
    expect(props(blocks()[1]).list).toEqual(props(blocks()[0]).list);
    expect((blocks()[1] as DocxParagraph).content[0]).toMatchObject({ props: { size: 28 } });
  });

  it("keeps alignment, highlights and tabs from Word", () => {
    const { editor, blocks } = open(textBlock(""));
    editor.view.pasteHTML(
      "<p class=MsoNormal align=center style='text-align:center'><b>CỘNG HÒA</b></p>" +
        "<p>Số<span style='mso-tab-count:1'>      </span><span style='background:yellow;mso-highlight:yellow'>5</span></p>",
    );
    expect(props(blocks()[0]).align).toBe("center");
    expect(text(blocks()[1])).toBe("Số\t5");
    expect(JSON.stringify(blocks()[1])).toContain('"highlight":"yellow"');
  });

  it("keeps free background colors from Word, but not those of web pages", () => {
    const html = "<p><span style='background:#FFE599'>a</span></p>";
    const { editor, blocks } = open(textBlock(""));
    editor.view.pasteHTML(html);
    expect(JSON.stringify(blocks())).not.toContain("shading");
    editor.commands.selectAll();
    editor.view.pasteHTML(`<html xmlns:w="urn:schemas-microsoft-com:office:word">${html}</html>`);
    expect(JSON.stringify(blocks())).toContain('"shading":"FFE599"');
  });

  it("turns layout tables in lists and cells into lines with tabs", () => {
    const { editor, blocks } = open(textBlock(""));
    editor.view.pasteHTML(
      "<ul><li><table><tr><td>STT</td><td><p>Tên</p><p>hàng</p></td></tr></table></li></ul>",
    );
    expect(blocks().map(text)).toEqual(["STT\tTên hàng"]);
  });

  it("adds words to a paragraph without changing it", () => {
    const { editor, blocks } = open({ ...(textBlock("ab") as DocxParagraph), props: { style: "u1" } });
    editor.commands.setTextSelection(2);
    editor.view.pasteHTML("<p style='text-align:center'>x</p>");
    expect(text(blocks()[0])).toBe("axb");
    expect(props(blocks()[0])).toEqual({ style: "u1" });
  });
});

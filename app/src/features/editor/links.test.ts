// @vitest-environment jsdom
import { CellSelection } from "@tiptap/pm/tables";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocxInline, DocxLink, DocxParagraph, RunProps } from "../../ipc/types";
import { linkTarget } from "../../shared/document/links";
import { useErrorDialog } from "../../shared/state/errorDialog";
import { openInEditor, testDocument, textBlock } from "./testing";

globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;
// jsdom has none.
Selection.prototype.modify ??= () => {};

const opened: unknown[] = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (_: string, args: unknown) => void opened.push(args),
}));
beforeEach(() => {
  opened.length = 0;
  useErrorDialog.setState({ error: null });
});

const A = { url: "https://a.test" };
const STYLED: RunProps = { style: "Siuktni" };
const text = (value: string, link?: DocxLink, props: RunProps = link ? STYLED : {}): DocxInline =>
  ({ type: "text", text: value, props, ...(link && { link }) });
const paragraph = (...content: DocxInline[]): DocxParagraph =>
  ({ type: "paragraph", props: {}, content });
const open = (...content: DocxInline[]) => openInEditor(testDocument([paragraph(...content)]));

describe("links", () => {
  it("come back as they were", () => {
    const blocks = [
      paragraph(
        text("a"),
        text("b\nc", { ...A, anchor: "x", tooltip: "y", extra: [["w:tgtFrame", "_blank"]] }),
        text("d", A, { style: "Siuktni", bold: true, color: "FF0000" }),
        text("e", { anchor: "muc" }, {}),
        text("f", A, { style: "Other" }),
        text("g", undefined, STYLED),
      ),
    ];
    expect(openInEditor(testDocument(blocks)).blocks()).toEqual(blocks);
  });

  it("stand outside of the formatting and never carry an unsafe address", () => {
    const { editor } = open(
      text("a", A, { ...STYLED, color: "FF0000" }),
      text("b", { url: "javascript:alert(1)" }),
    );
    const [safe, unsafe] = editor.view.dom.querySelectorAll("a");
    expect(safe.getAttribute("href")).toBe("https://a.test");
    expect(safe.querySelector("span")!.style.color).not.toBe("");
    expect(safe.parentElement!.tagName).toBe("P");
    expect(unsafe.hasAttribute("href")).toBe(false);
  });

  it("are inserted at the cursor and end there", () => {
    const { editor, blocks } = open(text("một ", undefined, { bold: true }));
    editor.commands.setTextSelection(5);
    editor.commands.applyLink(A, "hai");
    editor.view.dispatch(editor.state.tr.insertText(" ba"));
    expect(blocks()).toEqual([
      paragraph(
        text("một ", undefined, { bold: true }),
        text("hai", A, { ...STYLED, bold: true }),
        text(" ba", undefined, { bold: true }),
      ),
    ]);
    editor.commands.undo();
    expect(editor.getText()).toBe("một ");
  });

  it("are made of the selection and taken away again", () => {
    const start = [text("một "), text("hai", undefined, { bold: true }), text(" ba")];
    const { editor, blocks } = open(...start);
    editor.commands.setTextSelection({ from: 3, to: 10 });
    editor.commands.applyLink(A, "t hai b");
    expect(blocks()).toEqual([
      paragraph(
        text("mộ"), text("t ", A), text("hai", A, { ...STYLED, bold: true }), text(" b", A),
        text("a"),
      ),
    ]);
    editor.commands.setTextSelection(6);
    editor.commands.removeLink();
    expect(blocks()).toEqual([paragraph(...start)]);
  });

  it("are edited as a whole from any place in them", () => {
    const { editor, blocks } = open(text("x"), text("ab", A), text("cd", A, { bold: true }), text("y"));
    for (const at of [2, 4, 6]) {
      editor.commands.setTextSelection(at);
      expect(linkTarget(editor.state)).toMatchObject({ from: 2, to: 6, text: "abcd" });
    }
    editor.commands.setTextSelection(1);
    expect(linkTarget(editor.state)!.link).toBeNull();
    editor.commands.setTextSelection(4);
    editor.commands.applyLink({ url: "https://b.test" }, "abcd");
    expect(editor.getText()).toBe("xabcdy");
    editor.commands.applyLink({ anchor: "muc" }, "mới");
    expect(blocks()[0]).toMatchObject({
      content: [text("x"), { text: "mới", link: { anchor: "muc" } }, text("y")],
    });
  });

  it("cover several paragraphs and only the selected cells", () => {
    const { editor, blocks } = openInEditor(testDocument([textBlock("một"), textBlock("hai")]));
    editor.commands.selectAll();
    expect(linkTarget(editor.state)!.text).toBeNull();
    editor.commands.applyLink(A, null);
    expect(blocks()).toEqual([paragraph(text("một", A)), paragraph(text("hai", A))]);

    editor.commands.setTextSelection(1);
    editor.commands.insertTable(2, 2);
    const cells: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name.startsWith("tableCell")) cells.push(pos);
    });
    cells.reverse().forEach((pos) =>
      editor.view.dispatch(editor.state.tr.insertText("ô", pos + 2)),
    );
    const at: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name.startsWith("tableCell")) at.push(pos);
    });
    // The first column.
    editor.view.dispatch(
      editor.state.tr.setSelection(CellSelection.create(editor.state.doc, at[0], at[2])),
    );
    editor.commands.applyLink({ url: "https://o.test" }, null);
    expect(editor.view.dom.querySelectorAll('td a[href="https://o.test"]')).toHaveLength(2);
    editor.commands.removeLink();
    expect(editor.view.dom.querySelectorAll("td a")).toHaveLength(0);
  });

  it("need text", () => {
    const { editor } = openInEditor(testDocument([textBlock(""), textBlock("")]));
    editor.commands.selectAll();
    expect(linkTarget(editor.state)).toBeNull();
  });

  it("survive clearing the formatting", () => {
    const { editor, blocks } = open(text("a", A, { ...STYLED, bold: true }));
    editor.commands.selectAll();
    editor.commands.clearFormatting();
    expect(blocks()).toEqual([paragraph(text("a", A))]);
  });

  it("are pasted from other programs when they are safe", () => {
    const { editor, blocks } = open();
    editor.view.pasteHTML('<p><a href="https://a.test">b</a><a href="javascript:x()">c</a></p>');
    expect(blocks()).toEqual([paragraph(text("b", A), text("c"))]);
  });

  it("open with the command key only", () => {
    const { editor } = open(text("abc", A), text("d", { url: "file:///x" }));
    const click = (index: number, pos: number, metaKey: boolean) => {
      editor.view.posAtCoords = () => ({ pos, inside: 0, affinity: 1 });
      const link = editor.view.dom.querySelectorAll("a")[index];
      const init = { bubbles: true, cancelable: true, metaKey, ctrlKey: metaKey };
      link.dispatchEvent(new MouseEvent("mousedown", init));
      const event = new MouseEvent("click", init);
      link.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(click(0, 2, false)).toBe(true);
    expect(opened).toEqual([]);
    expect(click(0, 2, true)).toBe(true);
    expect(opened).toEqual([{ url: "https://a.test" }]);
    click(1, 5, true);
    expect(opened).toHaveLength(1);
    expect(useErrorDialog.getState().error).not.toBeNull();
  });

  it("jump to a bookmark", () => {
    const { editor } = openInEditor(
      testDocument([
        paragraph(text("abc", { anchor: "muc" })),
        paragraph(
          { type: "opaque", kind: "marker", xml: '<w:bookmarkStart w:id="1" w:name="muc"/>', text: "" },
          text("đích"),
        ),
      ]),
    );
    editor.view.posAtCoords = () => ({ pos: 2, inside: 0, affinity: 1 });
    editor.view.dom
      .querySelector("a")!
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true, metaKey: true, ctrlKey: true }));
    expect(editor.state.selection.$from.parent.textContent).toContain("đích");
  });
});

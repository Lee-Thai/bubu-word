// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { DocxDocument, HeaderFooter } from "../../../ipc/types";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { useEditorBridge } from "../../../shared/state/editorBridge";
import {
  changeLayout, currentHeaders, enterRegion, leaveRegion, useRegion,
} from "../../../shared/state/region";
import { usePageRoom } from "../../../shared/state/pageRoom";
import { withPageNumbers } from "../../../shared/document/headers";
import { DocumentEditor } from "../DocumentEditor";
import { testDocument, textBlock } from "../testing";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const scrollTo = vi.fn();
Element.prototype.scrollIntoView = scrollTo;

const header = (text: string, pages: HeaderFooter["pages"] = "default"): HeaderFooter => ({
  region: "header", pages, blocks: [textBlock(text)],
});
const bridge = useEditorBridge.getState;
const layout = () => useDocumentInfo.getState();

async function open(change: Partial<DocxDocument> = {}) {
  const doc = { ...testDocument([textBlock("Nội dung")]), ...change };
  layout().load(doc);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });
  const onChange = vi.fn();
  await act(async () => root.render(<DocumentEditor document={doc} zoom={1} onChange={onChange} />));
  return { container, onChange };
}

const run = (change: () => unknown) => act(async () => void change());
const type = (text: string) => run(() => bridge().editor!.commands.insertContent(text));

beforeEach(() => useRegion.setState({ active: null, read: null }));

describe("headers and footers", () => {
  it("keeps untouched ones as they were read", async () => {
    const headers = [header("Đầu trang")];
    const { onChange } = await open({ headers });
    await run(() => enterRegion("header"));
    await run(leaveRegion);
    expect(bridge().readDocument!().headers).toBe(headers);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("stores what is typed as one step to undo", async () => {
    const { container, onChange } = await open();
    await run(() => enterRegion("header"));
    expect(bridge().editor).not.toBe(bridge().body);
    expect(bridge().body!.isEditable).toBe(false);
    await type("Công ty ");
    await type("Gấu Trúc");
    expect(onChange).toHaveBeenCalled();
    // Saving does not have to wait for leaving.
    expect(currentHeaders()).toMatchObject([{ region: "header", pages: "default" }]);
    // Saved now, so leaving must not count as another change.
    onChange.mockClear();
    await run(leaveRegion);
    expect(onChange).not.toHaveBeenCalled();
    expect(bridge().editor).toBe(bridge().body);
    expect(bridge().body!.isEditable).toBe(true);
    expect(container.querySelector(".region")!.textContent).toBe("Công ty Gấu Trúc");
    expect(layout().headers).toHaveLength(1);
    await run(() => bridge().body!.commands.undo());
    expect(layout().headers).toEqual([]);
    expect(onChange).toHaveBeenCalled();
    expect(container.querySelector(".region")).toBeNull();
    expect(bridge().body!.getText()).toBe("Nội dung");
    await run(() => bridge().body!.commands.redo());
    expect(layout().headers).toHaveLength(1);
  });

  it("goes on undoing in the document", async () => {
    await open();
    await run(() => changeLayout(({ page }) => ({ page: { ...page, marginTop: 2000 } })));
    await run(() => enterRegion("footer"));
    await type("x");
    await run(() => bridge().editor!.commands.undo());
    expect(layout().page!.marginTop).toBe(2000);
    await run(() => bridge().editor!.commands.undo());
    expect(layout().page!.marginTop).toBe(1440);
    expect(useRegion.getState().active?.region).toBe("footer");
    expect(scrollTo).toHaveBeenCalled();
  });

  it("puts page numbers into the header that is being edited", async () => {
    const { container } = await open();
    await run(() => enterRegion("header"));
    await type("Mật");
    await run(() =>
      changeLayout((now) =>
        withPageNumbers(now, { region: "header", align: "center", style: "word" }, true, "Trang"),
      ),
    );
    expect(layout().page!.titlePage).toBe(true);
    const first = layout().headers.find((h) => h.pages === "first")!;
    expect(first.blocks).toHaveLength(1);
    const usual = container.querySelector('[data-region="header"][data-pages="default"]')!;
    expect(usual.textContent).toContain("Mật");
    expect(usual.querySelector('.page-field[data-kind="page"]:not(.page)')).not.toBeNull();
    await run(leaveRegion);
    expect(bridge().readDocument!().headers).toEqual(layout().headers);
  });

  it("opens on a double click in the margin, which leaves the cursor alone", async () => {
    const { container } = await open();
    const paper = container.querySelector(".page")!;
    paper.getBoundingClientRect = () => new DOMRect(0, 0, 11906 / 15, 16838 / 15);
    const press = (type: string, clientY: number) =>
      run(() => paper.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY })));
    const { body } = bridge();
    await run(() => body!.commands.setTextSelection(2));
    await press("mousedown", 30);
    expect(body!.state.selection.from).toBe(2);
    await press("dblclick", 30);
    expect(useRegion.getState().active).toEqual({ region: "header", pages: "default", index: 0 });
    await press("dblclick", 1100);
    expect(useRegion.getState().active?.region).toBe("footer");
    await press("dblclick", 500);
    expect(useRegion.getState().active).toBeNull();
    await press("mousedown", 500);
    expect(body!.state.selection.from).toBe("Nội dung".length + 1);
  });

  it("edits the header of the page that was clicked", async () => {
    const { container } = await open({
      headers: [header("Trang đầu", "first"), header("Các trang khác")],
      page: { ...testDocument([]).page, titlePage: true },
    });
    const blank = { start: { block: 0, line: 0 }, used: 0 };
    await run(() => usePageRoom.setState({ pages: [blank, blank, blank] }));
    const papers = [...container.querySelectorAll(".paper")];
    expect(papers.map((p) => p.querySelector('[data-region="header"]')!.textContent)).toEqual([
      "Trang đầu", "Các trang khác", "Các trang khác",
    ]);
    await run(() => enterRegion("header", undefined, 2));
    expect(useRegion.getState().active).toEqual({ region: "header", pages: "default", index: 2 });
    // The editor takes the place of the copy.
    expect(papers[2].querySelector('[data-region="header"]')).toBeNull();
    expect(papers[1].querySelector('[data-region="header"]')).not.toBeNull();
    await run(() => enterRegion("header", "first"));
    expect(useRegion.getState().active?.index).toBe(0);
    await run(() => enterRegion("header", "default", 0));
    expect(useRegion.getState().active?.index).toBe(1);
  });

  it("does not take page breaks or foreign fields", async () => {
    await open();
    await run(() => enterRegion("footer"));
    const editor = bridge().editor!;
    expect(editor.commands.insertPageBreak()).toBe(false);
    await run(() =>
      editor.view.pasteHTML(
        '<span data-page-field="INCLUDETEXT x" data-text="9">a</span><span data-page-field="PAGE">b</span>',
        new Event("paste") as ClipboardEvent,
      ),
    );
    const fields: string[] = [];
    editor.state.doc.descendants((n) => void (n.type.name === "pageField" && fields.push(n.attrs.code)));
    expect(fields).toEqual(["PAGE"]);
  });

  it("formats a page number like text", async () => {
    await open();
    await run(() => enterRegion("footer"));
    await run(() => bridge().editor!.commands.insertPageField("PAGE"));
    await run(() => bridge().editor!.chain().selectAll().toggleCharacter("bold").run());
    const [block] = currentHeaders()[0].blocks;
    expect(block).toMatchObject({ content: [{ type: "field", code: "PAGE", props: { bold: true } }] });
  });
});

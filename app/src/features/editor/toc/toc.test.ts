// @vitest-environment jsdom
import { undo, redo } from "@tiptap/pm/history";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, expect, test, vi as vitest } from "vitest";
import type { DocxBlock, DocxStyle, DocxToc } from "../../../ipc/types";
import { currentToc } from "../../../shared/document/toc";
import { vi } from "../../../shared/i18n/vi";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { pageAt } from "../regions/numbers";
import { openInEditor, testDocument, textBlock } from "../testing";
import { DELAY, updateToc } from "./update";

beforeEach(() => void vitest.useFakeTimers());
afterEach(() => void vitest.useRealTimers());

const style = (id: string, name: string): DocxStyle => ({
  id, name, kind: "paragraph", isDefault: false, paragraph: {}, run: { font: "Arial", size: 24 },
});

const heading = (text: string, level = 1): DocxBlock => ({
  type: "paragraph",
  props: { style: level === 1 ? "u1" : `u${level}` },
  content: text ? [{ type: "text", text, props: {} }] : [],
});

function open(blocks: DocxBlock[]) {
  const doc = testDocument(blocks);
  doc.styles.push(
    style("u2", "heading 2"), style("u3", "heading 3"), style("u4", "heading 4"),
    style("Mucluc", "TOC Heading"), style("ML1", "toc 1"), style("ML2", "toc 2"),
    style("ML3", "toc 3"), style("ML4", "toc 4"),
  );
  const opened = openInEditor(doc);
  const { editor } = opened;
  const toc = () => opened.blocks().find((b): b is DocxToc => b.type === "toc");
  const lines = () =>
    toc()?.entries.map((e) => e.content.map((c) => ("text" in c ? c.text : "")).join(""));
  /** Position of the text of the paragraph with these words, outside of the contents. */
  const find = (text: string) => {
    let at = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "toc") return false;
      if (node.type.name === "paragraph" && node.textContent === text) at = pos + 1;
      return true;
    });
    return at;
  };
  const wait = () => vitest.advanceTimersByTime(DELAY + 10);
  return { ...opened, toc, lines, find, wait };
}

const sample = () => [heading("Một"), textBlock("chữ"), heading("Hai", 2), heading("Bốn", 4)];

test("inserts the headings with links, tabs and a title", () => {
  const { editor, toc, lines, blocks } = open(sample());
  editor.commands.setTextSelection(1);
  expect(editor.commands.insertToc(3)).toBe(true);
  expect(lines()).toEqual(["Một\t1", "Hai\t1"]);
  const { entries, code, sdt } = toc()!;
  expect(code).toBe(' TOC \\o "1-3" \\h \\z \\u ');
  expect(sdt).toContain("Table of Contents");
  expect(entries.map((e) => e.props.style)).toEqual(["ML1", "ML2"]);
  expect(entries[0].props.tabs).toEqual([{ pos: 9026, align: "right", leader: "dot" }]);
  const [title, , target] = blocks();
  expect(title).toMatchObject({ props: { style: "Mucluc" }, content: [{ text: vi.toc.heading }] });
  // Every line leads to the bookmark of its heading.
  const link = entries[0].content[0];
  const name = (target as { props: { bookmark?: string } }).props.bookmark;
  expect(name).toMatch(/^_Toc\d{9}$/);
  expect(link).toMatchObject({ link: { anchor: name } });
  // The cursor stands behind it.
  expect(editor.state.selection.$from.parent.textContent).toBe("Một");
  // Only one, and undone in one step.
  expect(editor.commands.insertToc(3)).toBe(false);
  undo(editor.state, editor.view.dispatch);
  expect(blocks()).toEqual(sample());
});

test("goes where the cursor is, also into the middle of a paragraph", () => {
  const { editor, blocks } = open([heading("Một"), textBlock("trước sau")]);
  editor.commands.setTextSelection(6 + 6);
  editor.commands.insertToc(3);
  const kinds = blocks().map((b) =>
    b.type === "paragraph" ? b.content.map((c) => ("text" in c ? c.text : "")).join("") : b.type,
  );
  expect(kinds).toEqual(["Một", "trước ", vi.toc.heading, "toc", "sau"]);
});

test("leaves no empty heading behind because of a bookmark", () => {
  const target: DocxBlock = {
    type: "paragraph",
    props: { style: "u1" },
    content: [
      { type: "opaque", kind: "marker", xml: '<w:bookmarkStart w:id="3" w:name="_Toc5"/>', text: "" },
      { type: "text", text: "Một", props: {} },
      { type: "opaque", kind: "marker", xml: '<w:bookmarkEnd w:id="3"/>', text: "" },
    ],
  };
  const { editor, blocks } = open([target]);
  editor.commands.setTextSelection(2);
  editor.commands.insertToc(3);
  expect(blocks().map((b) => b.type)).toEqual(["paragraph", "toc", "paragraph"]);
  expect(blocks()[2]).toEqual(target);
  undo(editor.state, editor.view.dispatch);
  editor.commands.setTextSelection(5);
  editor.commands.insertToc(3);
  expect(blocks()[0]).toEqual(target);
  expect(blocks()[2].type).toBe("toc");
});

test("deleting next to a bookmark keeps it and does something at once", () => {
  const start = { type: "opaque" as const, kind: "marker" as const, xml: "<w:bookmarkStart/>", text: "" };
  const end = { ...start, xml: "<w:bookmarkEnd/>" };
  const word = { type: "text" as const, text: "Một", props: {} };
  const bookmarked: DocxBlock = { type: "paragraph", props: {}, content: [start, word, end] };
  const { editor, blocks } = open([textBlock("a"), bookmarked, textBlock("b")]);
  const press = (key: string) =>
    editor.view.someProp("handleKeyDown", (f) => f(editor.view, new KeyboardEvent("keydown", { key })));
  editor.commands.setTextSelection(5);
  press("Backspace");
  expect(blocks()).toHaveLength(2);
  expect(blocks()[0]).toMatchObject({ content: [{ text: "a" }, start, word, end] });
  editor.commands.setTextSelection(6);
  press("Delete");
  expect(blocks()).toHaveLength(1);
  expect(blocks()[0]).toMatchObject({ content: [{ text: "a" }, start, word, end, { text: "b" }] });
});

test("adds a line for the cursor at the end of the document", () => {
  const { editor, blocks } = open([heading("Một")]);
  editor.commands.setTextSelection(4);
  editor.commands.insertToc(3);
  expect(blocks().map((b) => b.type)).toEqual(["paragraph", "paragraph", "toc", "paragraph"]);
  editor.commands.insertContent("x");
  expect(blocks()[3]).toMatchObject({ props: {}, content: [{ text: "x" }] });
});

test("says no without headings", () => {
  const { editor, blocks } = open([textBlock("chữ"), heading("")]);
  expect(editor.commands.insertToc(3)).toBe(false);
  expect(editor.commands.setTocLevels(2)).toBe(false);
  expect(editor.commands.removeToc()).toBe(false);
  expect(blocks()).toHaveLength(2);
});

test("follows the headings a moment after an edit, and undo leaves it alone", () => {
  const { editor, lines, find, wait } = open(sample());
  editor.commands.insertToc(3);
  wait();
  editor.commands.insertContentAt(find("Một") + 3, " nữa");
  vitest.advanceTimersByTime(DELAY / 2);
  expect(lines()![0]).toBe("Một\t1");
  wait();
  expect(lines()![0]).toBe("Một nữa\t1");
  // A normal paragraph becomes a heading, and a heading goes away.
  editor.commands.setTextSelection(find("chữ"));
  editor.commands.setParagraphStyle("u2");
  editor.commands.deleteRange({ from: find("Hai") - 1, to: find("Hai") + 4 });
  wait();
  expect(lines()).toEqual(["Một nữa\t1", "chữ\t1"]);

  undo(editor.state, editor.view.dispatch);
  wait();
  expect(find("Hai")).toBeGreaterThan(0);
  expect(lines()).toContain("Hai\t1");
  redo(editor.state, editor.view.dispatch);
  wait();
  expect(lines()).not.toContain("Hai\t1");
});

test("a file that was only opened stays as Word left it", () => {
  const linked = (text: string) => ({
    type: "text" as const, text, props: {}, link: { anchor: "_Toc1" },
  });
  const old: DocxToc = {
    type: "toc",
    code: ' TOC \\o "1-3" \\h ',
    entries: [{ props: { style: "ML1" }, content: [linked("Cũ\t7")] }],
  };
  const { editor, blocks, lines, wait } = open([old, heading("Một")]);
  wait();
  updateToc(editor.view);
  expect(blocks()).toEqual([old, heading("Một")]);
  // Any edit brings it up to date. Saving does not wait for the pause.
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, "x");
  updateToc(editor.view);
  expect(lines()).toEqual(["Mộtx\t1"]);
});

test("keeps the bookmarks and the formatting of Word", () => {
  const run = (text: string, bold = false) => ({
    type: "text" as const, text, link: { anchor: "_Toc5" },
    // The link style is on the heading only, not on the dots and the page.
    props: bold ? { bold, style: "Siuktni" } : {},
  });
  const mark = (xml: string): DocxBlock => ({
    type: "paragraph",
    props: { style: "u1" },
    content: [
      { type: "opaque", kind: "marker", xml, text: "" },
      { type: "text", text: "Một", props: {} },
    ],
  });
  const { editor, toc, wait } = open([
    {
      type: "toc",
      code: ' TOC \\o "1-3" ',
      entries: [{ props: { style: "ML1", spaceAfter: 40 }, content: [run("Cũ", true), run("\t7")] }],
    },
    mark('<w:bookmarkStart w:id="3" w:name="_Toc5"/>'),
    heading("Hai", 2),
  ]);
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, "x");
  wait();
  const [first, second] = toc()!.entries;
  expect(first.props).toMatchObject({ style: "ML1", spaceAfter: 40 });
  expect(first.content).toEqual([run("Một", true), run("\t1")]);
  expect(second.props.style).toBe("ML2");
  expect(second.content[0]).toMatchObject({ text: "Haix", props: { bold: true } });
});

test("splitting a heading gives the second part a bookmark of its own", () => {
  const { editor, toc, find, wait } = open([heading("Một hai")]);
  editor.commands.insertToc(3);
  editor.commands.setTextSelection(find("Một hai") + 3);
  editor.commands.splitBlock();
  wait();
  const anchors = toc()!.entries.map((e) => (e.content[0] as { link: { anchor: string } }).link.anchor);
  expect(new Set(anchors).size).toBe(2);
});

test("changes the number of levels and removes title and contents", () => {
  const { editor, lines, blocks, wait } = open(sample());
  editor.commands.insertToc(3);
  editor.commands.setTocLevels(6);
  vitest.advanceTimersByTime(1);
  expect(lines()).toEqual(["Một\t1", "Hai\t1", "Bốn\t1"]);
  editor.commands.setTocLevels(1);
  vitest.advanceTimersByTime(1);
  expect(lines()).toEqual(["Một\t1"]);
  editor.commands.removeToc();
  wait();
  expect(blocks().map((b) => b.type)).toEqual(Array(4).fill("paragraph"));
  undo(editor.state, editor.view.dispatch);
  expect(lines()).toBeDefined();
});

test("shows a note when all headings are gone, and fills again", () => {
  const { editor, lines, find, wait } = open([heading("Một"), textBlock("chữ")]);
  editor.commands.insertToc(3);
  const at = find("Một");
  editor.commands.setTextSelection(at);
  editor.commands.setParagraphStyle("Normal");
  wait();
  expect(lines()).toEqual([vi.toc.empty]);
  editor.commands.setTextSelection(find("chữ"));
  editor.commands.setParagraphStyle("u1");
  wait();
  expect(lines()).toEqual(["chữ\t1"]);
});

test("numbers of numbered headings come along", () => {
  const { editor, lines } = open([
    textBlock("a"),
    ...["Một", "Hai"].map((text) => ({ ...heading(text), type: "paragraph" }) as DocxBlock),
  ]);
  const numId = useDocumentInfo.getState().addNumbering({
    restart: false, added: true,
    levels: [{ format: "upperRoman", text: "%1.", start: 1, indentLeft: 0, indentFirst: 0 }],
  });
  editor.commands.setTextSelection({ from: 5, to: editor.state.doc.content.size - 1 });
  editor.commands.setParagraphProps({ list: { numId, level: 0 } });
  editor.commands.setTextSelection(1);
  editor.commands.insertToc(3);
  expect(lines()).toEqual(["I. Một\t1", "II. Hai\t1"]);
});

test("keys next to it and inside do no harm", () => {
  const { editor, lines, blocks, find, wait } = open(sample());
  editor.commands.insertToc(3);
  wait();
  const press = (key: string) =>
    editor.view.someProp("handleKeyDown", (f) => f(editor.view, new KeyboardEvent("keydown", { key })));
  // At the start of the text behind it: selects it, as in Word, but never joins.
  editor.commands.setTextSelection(find("Một"));
  press("Backspace");
  expect(editor.state.selection).toBeInstanceOf(NodeSelection);
  expect(lines()).toHaveLength(2);
  press("Backspace");
  expect(lines()).toBeUndefined();
  undo(editor.state, editor.view.dispatch);
  expect(lines()).toHaveLength(2);

  const toc = currentToc(editor.state)!;
  const count = blocks().length;
  const end = toc.pos + toc.node.nodeSize - 2;
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, toc.pos + 4)));
  press("Enter");
  expect(blocks()).toHaveLength(count);
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, end)));
  press("Enter");
  expect(blocks()).toHaveLength(count + 1);
  // What is typed into a line does not stay.
  editor.commands.insertContentAt(toc.pos + 3, "zzz");
  wait();
  expect(lines()).toEqual(["Một\t1", "Hai\t1"]);
});

test("copied headings and whole documents paste without a foreign field", () => {
  const { editor, blocks } = open(sample());
  editor.commands.insertToc(3);
  const html = editor.getHTML();
  editor.commands.selectAll();
  editor.view.pasteHTML(html, new Event("paste") as ClipboardEvent);
  expect(blocks().filter((b) => b.type === "toc")).toHaveLength(1);
  // From elsewhere, only the text comes along.
  const foreign = html.replace(/&quot;token&quot;:&quot;[^&]*/g, "&quot;token&quot;:&quot;x");
  editor.commands.selectAll();
  editor.view.pasteHTML(foreign, new Event("paste") as ClipboardEvent);
  expect(blocks().some((b) => b.type === "toc")).toBe(false);
  expect(editor.getText()).toContain("Một 1");
});

test("finds the page of a line", () => {
  expect(pageAt(100, [], 1000)).toBe(0);
  expect(pageAt(1001, [], 1000)).toBe(0);
  expect(pageAt(1100, [], 1000)).toBe(1);
  expect(pageAt(400, [300], 1000)).toBe(1);
  expect(pageAt(1400, [300], 1000)).toBe(2);
  expect(pageAt(200, [300], 1000)).toBe(0);
});

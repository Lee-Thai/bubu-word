// @vitest-environment jsdom
import { beforeEach, expect, it, onTestFinished } from "vitest";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { findMatches } from "./findMatches";
import { replaceAll, replaceCurrent, search, searchKey, searchPlugin, step } from "./searchPlugin";

let editor: Editor;
const open = (html: string) => {
  Element.prototype.scrollIntoView = () => {};
  const opened = new Editor({ extensions: [StarterKit], content: html });
  // ProseMirror reads the DOM again a moment after a change, when jsdom may be gone.
  onTestFinished(() => opened.destroy());
  editor = opened;
  editor.registerPlugin(searchPlugin());
};
const found = (query: string, matchCase = false) =>
  findMatches(editor.state.doc, query, matchCase).map((m) =>
    editor.state.doc.textBetween(m.from, m.to),
  );

beforeEach(() => open("<p>Hợp <b>đồng</b> và HỢP ĐỒNG</p><p>hợp<br>đồng</p>"));

it("finds across formatting, with and without case", () => {
  expect(found("hợp đồng")).toEqual(["Hợp đồng", "HỢP ĐỒNG"]);
  expect(found("Hợp đồng", true)).toEqual(["Hợp đồng"]);
  expect(found("")).toEqual([]);
});

it("finds accents stored in another form", () => {
  open(`<p>a ${"tiếng".normalize("NFD")} b</p>`);
  expect(found("TIẾNG")).toEqual(["tiếng".normalize("NFD")]);
  expect(found("tiêng")).toEqual([]);
});

it("finds Korean syllables stored as letters", () => {
  const apart = "분해된 한글".normalize("NFD");
  open(`<p>한글 ${apart} e</p>`);
  expect(found("한글")).toEqual(["한글", "한글".normalize("NFD")]);
  expect(found("해된")).toEqual(["해된".normalize("NFD")]);
  expect(found(apart)).toEqual([apart]);
});

it("steps around and replaces one match at a time", () => {
  open("<p>a a a</p>");
  search(editor, "a", false);
  step(editor, -1);
  expect(searchKey.getState(editor.state)?.current).toBe(2);
  step(editor, 1);
  replaceCurrent(editor, "aa");
  expect(editor.getText()).toBe("aa a a");
  // The replacement itself is skipped.
  expect(editor.state.selection.from).toBe(4);
});

it("replaces all in one undo step and keeps formatting", () => {
  search(editor, "đồng", false);
  expect(replaceAll(editor, "tác")).toBe(3);
  expect(editor.getHTML()).toBe("<p>Hợp <strong>tác</strong> và HỢP tác</p><p>hợp<br>tác</p>");
  editor.commands.undo();
  expect(found("đồng")).toHaveLength(3);
});

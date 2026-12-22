// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { openInEditor, testDocument, textBlock } from "../testing";
import { CursorScroll, holdsScroll } from "./scroll";

/** An editor in a window 100 high, with the cursor at a height. */
function start() {
  const { editor } = openInEditor(testDocument([textBlock("ab"), textBlock("cd")]));
  const { view } = editor;
  const canvas = document.createElement("div");
  canvas.className = "app-canvas";
  canvas.append(view.dom);
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  const cursorAt = (y: number) =>
    vi.spyOn(view, "coordsAtPos").mockReturnValue({ top: y, bottom: y + 10, left: 0, right: 0 });
  let scrolls = 0;
  editor.on("transaction", ({ transaction }) => (scrolls += transaction.scrolledIntoView ? 1 : 0));
  const scroll = new CursorScroll(view);
  scroll.fits(view.state.doc);
  return { editor, view, scroll, cursorAt, scrolls: () => scrolls };
}

it("waits with scrolling after Enter until pages fit the text again", () => {
  const { editor, view, scroll, cursorAt, scrolls } = start();
  view.dispatch(view.state.tr.insertText("x", 3));
  cursorAt(500);
  expect(holdsScroll(view)).toBe(true);
  // The new line is back on the page it belongs to.
  cursorAt(50);
  scroll.fits(editor.state.doc);
  scroll.release();
  expect(scrolls()).toBe(0);
});

it("scrolls afterwards when the cursor really is out of sight", () => {
  const { view, scroll, cursorAt, scrolls } = start();
  view.dispatch(view.state.tr.insertText("x", 3));
  cursorAt(500);
  expect(holdsScroll(view)).toBe(true);
  scroll.fits(view.state.doc);
  scroll.release();
  expect(scrolls()).toBe(1);
  scroll.release();
  expect(scrolls()).toBe(1);
});

it("scrolls right away when only the cursor moved, or it is in sight", () => {
  const { view, cursorAt } = start();
  cursorAt(500);
  expect(holdsScroll(view)).toBe(false);
  view.dispatch(view.state.tr.insertText("x", 3));
  cursorAt(50);
  expect(holdsScroll(view)).toBe(false);
});

it("holds nothing in an editor without pages", () => {
  const { view, scroll, cursorAt } = start();
  scroll.destroy();
  cursorAt(500);
  expect(holdsScroll(view)).toBe(false);
});

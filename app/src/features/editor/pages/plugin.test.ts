// @vitest-environment jsdom
import { expect, it } from "vitest";
import { openInEditor, testDocument, textBlock } from "../testing";
import { noBreaks } from "./breaks";
import { showBreaks } from "./plugin";

function start() {
  const { editor } = openInEditor(testDocument([textBlock("ab"), textBlock("cd")]));
  /** Moves the paragraph with an index down. */
  const show = (...moved: [index: number, margin: number][]) => {
    const at = (index: number) => {
      let pos = 0;
      for (let i = 0; i < index; i++) pos += editor.state.doc.child(i).nodeSize;
      return { node: editor.state.doc.child(index), pos };
    };
    const spots = moved.map(([index, margin]) => ({ ...at(index), margin }));
    return showBreaks(editor.view, { ...noBreaks(), moved: spots });
  };
  const tops = () =>
    [...editor.view.dom.querySelectorAll("p")].map((p) => p.classList.contains("page-top"));
  return { editor, show, tops };
}

it("tells whether anything changed", () => {
  const { show, tops } = start();
  expect(show()).toBe(false);
  expect(show([1, 50])).toBe(true);
  expect(tops()).toEqual([false, true]);
  expect(show([1, 50])).toBe(false);
  expect(show([1, 60])).toBe(true);
  expect(show()).toBe(true);
  expect(tops()).toEqual([false, false]);
});

it("moves a new paragraph that takes the place of the one that started the page", () => {
  const { editor, show, tops } = start();
  show([1, 50]);
  // Same index and position as before, but the old one took its margin along.
  editor.chain().setTextSelection(3).splitBlock().run();
  expect(tops()).toEqual([false, false, true]);
  expect(show([1, 50])).toBe(true);
  expect(tops()).toEqual([false, true, false]);
});

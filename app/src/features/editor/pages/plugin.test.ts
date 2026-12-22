// @vitest-environment jsdom
import { expect, it } from "vitest";
import { openInEditor, testDocument, textBlock } from "../testing";
import type { Breaks } from "./breaks";
import type { Source } from "./flow";
import { showBreaks } from "./plugin";

function start() {
  const { editor } = openInEditor(testDocument([textBlock("ab"), textBlock("cd")]));
  const show = (moved: Breaks["moved"]) => {
    const sources: Partial<Source>[] = [];
    editor.state.doc.forEach((node, pos) => void sources.push({ node, pos }));
    return showBreaks(editor.view, { holes: [], gaps: [], moved, blank: [] }, sources as Source[]);
  };
  const tops = () =>
    [...editor.view.dom.querySelectorAll("p")].map((p) => p.classList.contains("page-top"));
  return { editor, show, tops };
}

it("tells whether anything changed", () => {
  const { show, tops } = start();
  expect(show([])).toBe(false);
  expect(show([{ block: 1, margin: 50 }])).toBe(true);
  expect(tops()).toEqual([false, true]);
  expect(show([{ block: 1, margin: 50 }])).toBe(false);
  expect(show([{ block: 1, margin: 60 }])).toBe(true);
  expect(show([])).toBe(true);
  expect(tops()).toEqual([false, false]);
});

it("moves a new paragraph that takes the place of the one that started the page", () => {
  const { editor, show, tops } = start();
  show([{ block: 1, margin: 50 }]);
  // Same index and position as before, but the old one took its margin along.
  editor.chain().setTextSelection(3).splitBlock().run();
  expect(tops()).toEqual([false, false, true]);
  expect(show([{ block: 1, margin: 50 }])).toBe(true);
  expect(tops()).toEqual([false, true, false]);
});

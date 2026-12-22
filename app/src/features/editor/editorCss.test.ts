// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import css from "./editor.css?raw";
import { openInEditor, testDocument, textBlock } from "./testing";

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

test("lines end at the last letter, with and without the focus", () => {
  // Like in the app, where TipTap adds its rules after ours.
  const ours = document.createElement("style");
  ours.textContent = css;
  const theirs = document.createElement("style");
  theirs.textContent = ".ProseMirror { white-space: pre-wrap; white-space: break-spaces; }";
  document.head.append(ours, theirs);
  const { dom } = openInEditor(testDocument([textBlock("a b")])).editor.view;
  dom.classList.add("doc-content");
  document.body.append(dom);
  expect(getComputedStyle(dom).whiteSpace).toBe("pre-wrap");
  dom.focus();
  expect(getComputedStyle(dom).whiteSpace).toBe("pre-wrap");
});

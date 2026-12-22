// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import css from "./editor.css?raw";
import { openInEditor, testDocument, textBlock } from "./testing";

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

test("no cell is positioned, as its background would cover the borders", () => {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  document.body.innerHTML =
    '<div class="doc-content"><table><tr><td></td><td class="selectedCell"></td></tr></table></div>';
  const cells = [...document.querySelectorAll("td")].map((td) => getComputedStyle(td).position);
  expect(cells).toEqual(["static", "static"]);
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

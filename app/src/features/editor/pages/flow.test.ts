// @vitest-environment jsdom
import { expect, it } from "vitest";
import css from "../editor.css?raw";
import { isStiff } from "./paragraphs";

const stiff = (style: string, marker?: string) => {
  const p = document.createElement("p");
  p.style.cssText = style;
  if (marker) p.dataset.marker = marker;
  document.body.append(p);
  return isStiff(p, getComputedStyle(p));
};

it("moves paragraphs as a whole when their first line has no width of its own", () => {
  expect(stiff("")).toBe(false);
  expect(stiff("text-indent: 38px")).toBe(false);
  expect(stiff("text-indent: -24px")).toBe(true);
  expect(stiff("text-indent: -24px", "37.")).toBe(true);
  expect(stiff("", "•")).toBe(true);
  expect(stiff("--border-top: 1px solid red")).toBe(true);
});

it("lets nothing float but the ends of the pages", () => {
  // A later float never stands above them, so it would go to the end of the document.
  expect(css).toContain(".page-holes");
  const rules = css.split("}").filter((rule) => /\bfloat:/.test(rule.replace(/\/\*[^]*?\*\//g, "")));
  expect(rules).toHaveLength(1);
  expect(rules[0]).toContain(".page-holes");
});

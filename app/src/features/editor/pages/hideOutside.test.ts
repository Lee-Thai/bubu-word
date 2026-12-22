// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { hideOutside } from "./hideOutside";

/** Every character is on a line of its own, 10 high. */
function layOut(html: string, top: number, bottom: number) {
  const window = document.createElement("div");
  window.innerHTML = html;
  const all = [...window.textContent!].length;
  const offsetOf = (range: Range) => {
    const before = document.createRange();
    before.setStart(window, 0);
    before.setEnd(range.startContainer, range.startOffset);
    return before.toString().length;
  };
  const boxOf = (range: Range) => {
    const from = offsetOf(range);
    const length = range.toString().length;
    return new DOMRect(0, from * 10, 5, Math.min(length, all) * 10);
  };
  Range.prototype.getBoundingClientRect = function () {
    return boxOf(this);
  };
  Range.prototype.getClientRects = function () {
    return [boxOf(this)] as unknown as DOMRectList;
  };
  vi.spyOn(window, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 5, bottom - top));
  return window;
}

const { getBoundingClientRect, getClientRects } = Range.prototype;
afterEach(() => {
  Object.assign(Range.prototype, { getBoundingClientRect, getClientRects });
  vi.restoreAllMocks();
});

const hidden = '<span style="visibility: hidden;">';

it("hides the lines above and below", () => {
  const window = layOut("<p>abcdef</p>", 20, 40);
  hideOutside(window);
  expect(window.innerHTML).toBe(`<p>${hidden}ab</span>cd${hidden}ef</span></p>`);
});

it("hides whole parts and leaves the rest as it is", () => {
  const window = layOut("<p><b>ab</b>cd</p><p>ef</p>", 20, 40);
  hideOutside(window);
  expect(window.innerHTML).toBe(`<p><b>${hidden}ab</span></b>cd</p><p>${hidden}ef</span></p>`);
});

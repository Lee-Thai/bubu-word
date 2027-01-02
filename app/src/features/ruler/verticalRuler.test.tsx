// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished } from "vitest";
import type { PageSetup } from "../../ipc/types";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { ONE_PAGE, usePageRoom } from "../../shared/state/pageRoom";
import { useUi } from "../../shared/state/ui";
import { testDocument, textBlock } from "../editor/testing";
import { ticks } from "./ticks";
import { VerticalRuler } from "./VerticalRuler";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const CM = 1440 / 2.54;
const A4 = { height: 29.7 * CM, marginTop: 2 * CM, marginBottom: 3 * CM };

function show(change: Partial<PageSetup> = {}) {
  const doc = testDocument([textBlock("abc")] as never);
  useDocumentInfo.getState().load({ ...doc, page: { ...doc.page, ...A4, ...change } });
  const host = document.body.appendChild(document.createElement("div"));
  const canvas = host.appendChild(document.createElement("div"));
  canvas.innerHTML = '<div class="page"></div>';
  const root = createRoot(host.appendChild(document.createElement("div")));
  onTestFinished(() => {
    act(() => root.unmount());
    host.remove();
    useUi.setState({ zoom: 1 });
    usePageRoom.setState({ pages: ONE_PAGE, current: 0 });
  });
  act(() => root.render(<VerticalRuler canvas={{ current: canvas }} />));
  const px = (selector: string, side: "top" | "bottom" | "height") =>
    parseFloat(host.querySelector<HTMLElement>(selector)!.style[side]);
  const shift = () =>
    parseFloat(/translateY\((.*)px\)/.exec(host.querySelector<HTMLElement>(".ruler-strip")!.style.transform)![1]);
  const numbers = () => [...host.querySelectorAll("span")].map((s) => s.textContent);
  return { px, shift, numbers };
}

it("is as long as the page and marks its margins, at any zoom", () => {
  const { px, numbers } = show();
  expect(px(".ruler-strip", "height")).toBeCloseTo(29.7 * 37.795, 0);
  expect(px(".ruler-text", "top")).toBeCloseTo(2 * 37.795, 0);
  expect(px(".ruler-text", "bottom")).toBeCloseTo(3 * 37.795, 0);
  const before = numbers();
  expect(before).toContain("27");
  act(() => useUi.setState({ zoom: 2 }));
  expect(px(".ruler-text", "top")).toBeCloseTo(4 * 37.795, 0);
  expect(numbers()).toEqual(before);
});

it("goes to the page with the cursor, also when that page is gone", () => {
  const { shift } = show();
  expect(shift()).toBe(0);
  act(() => usePageRoom.setState({ pages: [ONE_PAGE[0], { ...ONE_PAGE[0], first: false }], current: 1 }));
  expect(shift()).toBeCloseTo(29.7 * 37.795 + 24, 0);
  act(() => usePageRoom.setState({ pages: ONE_PAGE }));
  expect(shift()).toBe(0);
});

it("counts both ways from zero", () => {
  const unit = 96 / 2.54;
  expect(ticks(2.5 * unit, 5 * unit, 1).map(({ n }) => n)).toEqual([-2, -1, 0, 1, 2]);
  expect(ticks(0, 0, 1).map(({ n }) => n)).toEqual([0]);
});

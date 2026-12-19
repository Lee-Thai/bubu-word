// @vitest-environment jsdom
import { act } from "react";
import type { Editor } from "@tiptap/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CurrentBorders } from "../../shared/document/tables";
import { vi as texts } from "../../shared/i18n/vi";
import { BorderMenu } from "./BorderMenu";

const setTableBorders = vi.fn();
const chain: Record<string, unknown> = { run: () => true };
chain.focus = () => chain;
chain.setTableBorders = (...args: unknown[]) => {
  setTableBorders(...args);
  return chain;
};
const restyleTableBorders = vi.fn();
chain.restyleTableBorders = (...args: unknown[]) => {
  restyleTableBorders(...args);
  return chain;
};
const editor = { chain: () => chain } as unknown as Editor;
let root: Root;

const show = (current: CurrentBorders) =>
  act(async () => root.render(<BorderMenu editor={editor} current={current} />));

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  setTableBorders.mockClear();
  restyleTableBorders.mockClear();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => act(async () => root.unmount()));

const button = (preset: keyof typeof texts.table.borders) =>
  document.querySelector<HTMLElement>(`[aria-label="${texts.table.borders[preset]}"]`)!;
const pressed = () =>
  [...document.querySelectorAll('[aria-pressed="true"]')].map((b) => b.getAttribute("aria-label"));
const width = () => document.querySelector("select")!;

async function pickWidth(value: string) {
  await act(async () => {
    width().value = value;
    width().dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it("lights the button that matches and shows the width, even an unusual one", async () => {
  await show({ preset: "outer", line: { size: 6, color: "FF0000" } });
  expect(pressed()).toEqual([texts.table.borders.outer]);
  expect(width().value).toBe("6");
  expect(document.querySelector<HTMLElement>(".border-sample")!.style.borderColor).not.toBe("");
  await show({ preset: null, line: null });
  expect(pressed()).toEqual([]);
});

it("changes the lines at once when a width is picked", async () => {
  await show({ preset: "all", line: { size: 4, color: null } });
  await pickWidth("18");
  expect(restyleTableBorders).toHaveBeenCalledWith({ size: 18 });
  await show({ preset: "all", line: { size: 18, color: null } });
  expect(width().value).toBe("18");
  // Only some lines, all different: they change too.
  await show({ preset: null, line: null });
  await pickWidth("8");
  expect(restyleTableBorders).toHaveBeenLastCalledWith({ size: 8 });
});

it("keeps a picked width for the next button when there are no lines", async () => {
  await show({ preset: "none", line: null });
  await pickWidth("24");
  expect(restyleTableBorders).not.toHaveBeenCalled();
  await show({ preset: "all", line: { size: 8, color: null } });
  expect(width().value).toBe("24");
  await act(async () => button("all").click());
  expect(setTableBorders).toHaveBeenCalledWith("all", expect.objectContaining({ size: 24 }));
  await show({ preset: "all", line: { size: 12, color: null } });
  expect(width().value).toBe("12");
});

// @vitest-environment jsdom
import { act } from "react";
import type { Editor } from "@tiptap/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => ["Arial"]) }));

import type { CurrentFormat } from "../../shared/document/currentFormat";
import { FontGroup } from "./FontGroup";

let root: Root;
const setRunStyle = vi.fn();
const chain = {
  focus: () => chain,
  setRunStyle: (style: object) => (setRunStyle(style), chain),
  run: () => true,
};
const editor = { chain: () => chain } as unknown as Editor;
const format = { font: "Arial", size: 24, color: null, highlight: null, shading: "12AB34" };

const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`) ??
  [...document.querySelectorAll("button")].find((b) => b.textContent === label);
const click = (label: string) => act(async () => button(label)!.click());

beforeEach(async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  setRunStyle.mockClear();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(<FontGroup editor={editor} format={format as unknown as CurrentFormat} />),
  );
  await click("Tô sáng");
});

afterEach(() => act(async () => root.unmount()));

it("sets a free color, starting from the current one", async () => {
  await click("Màu khác…");
  expect(document.querySelector<HTMLInputElement>('input[aria-label="Mã màu"]')!.value).toBe("12AB34");
  await click("Dùng màu này");
  expect(setRunStyle).toHaveBeenCalledExactlyOnceWith({ highlight: null, shading: "12AB34" });
  expect(button("Không tô")).toBeUndefined();
});

it("replaces the free color with a fixed one or none", async () => {
  await click("Vàng");
  expect(setRunStyle).toHaveBeenLastCalledWith({ highlight: "yellow", shading: null });
  await click("Tô sáng");
  await click("Không tô");
  expect(setRunStyle).toHaveBeenLastCalledWith({ highlight: null, shading: null });
});

// @vitest-environment jsdom
import { act } from "react";
import type { Editor } from "@tiptap/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => ["Arial"]) }));

import { FontPicker } from "./FontPicker";

let root: Root;
const setRunStyle = vi.fn();
const chain = {
  focus: () => chain,
  setRunStyle: (style: object) => (setRunStyle(style), chain),
  run: () => true,
};
const editor = { chain: () => chain, commands: { focus: vi.fn() } } as unknown as Editor;

const input = () => document.querySelector<HTMLInputElement>("input.font-size")!;
const dialog = () => document.querySelector("dialog");
const type = (value: string) =>
  act(async () => {
    input().focus();
    // React only notices values set through the native setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
const enter = async () => {
  const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => input().dispatchEvent(event));
  return event;
};

beforeEach(async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  setRunStyle.mockClear();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<FontPicker editor={editor} font="Arial" size={24} />));
});

afterEach(() => act(async () => root.unmount()));

it.each(["2000", "1639", "0", "0,5", "-3", "abc"])("explains why %s is refused", async (value) => {
  await type(value);
  const event = await enter();
  expect(dialog()?.textContent).toContain("từ 1 đến 1638");
  expect(event.defaultPrevented).toBe(true);
  expect(setRunStyle).not.toHaveBeenCalled();
  expect(input().value).toBe("12");

  await act(async () => dialog()!.querySelector("button")!.click());
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(input());
});

it("explains a refused size when the field loses focus", async () => {
  await type("2000");
  await act(async () => input().blur());
  expect(dialog()).not.toBeNull();
});

it.each([
  ["1", 2],
  ["1638", 3276],
  ["12,5", 25],
])("applies %s", async (value, size) => {
  await type(value);
  await enter();
  expect(setRunStyle).toHaveBeenCalledWith({ size });
  expect(dialog()).toBeNull();
});

it("puts the old size back without a message when the field is empty", async () => {
  await type("");
  await enter();
  expect(dialog()).toBeNull();
  expect(input().value).toBe("12");
});

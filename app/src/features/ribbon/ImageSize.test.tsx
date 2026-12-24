// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Editor } from "@tiptap/react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { useErrorDialog } from "../../shared/state/errorDialog";
import { ImageSize } from "./ImageSize";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const setImageSize = vi.fn();
const focus = vi.fn(() => (document.activeElement as HTMLElement).blur());
const editor = { commands: { setImageSize }, view: { focus } } as unknown as Editor;

beforeEach(() => {
  setImageSize.mockClear();
  useErrorDialog.setState({ error: null });
});

async function show() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });
  const image = { width: 1_800_000, height: 900_000, cropping: false, placement: "inline" as const, align: null };
  await act(async () => root.render(<ImageSize editor={editor} image={image} />));
  const [width, height] = container.querySelectorAll("input");
  const type = (input: HTMLInputElement, value: string) =>
    act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const press = (input: HTMLInputElement, key: string) =>
    act(async () => {
      input.focus();
      input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  const enter = (input: HTMLInputElement) => press(input, "Enter");
  return { width, height, type, enter, press };
}

it("keeps the proportions and takes a decimal comma", async () => {
  const { width, height, type, enter } = await show();
  expect([width.value, height.value]).toEqual(["5", "2,5"]);
  await type(height, "1,25");
  await enter(height);
  expect(document.activeElement).toBe(document.body);
  expect(setImageSize).toHaveBeenCalledOnce();
  expect(setImageSize).toHaveBeenCalledWith({ width: 900_000, height: 450_000 });
});

it.each(["0", "-3", "abc", "100"])("refuses %s and says what is allowed", async (value) => {
  const { width, type, enter } = await show();
  await type(width, value);
  await enter(width);
  expect(setImageSize).not.toHaveBeenCalled();
  expect(width.value).toBe("5");
  expect(useErrorDialog.getState().error?.message).toMatch(/0,1 đến 55,88/);
});

it("puts the old value back when left empty", async () => {
  const { width, type, enter } = await show();
  await type(width, "");
  await enter(width);
  expect(width.value).toBe("5");
  expect(useErrorDialog.getState().error).toBeNull();
});

it("drops what was typed on Escape", async () => {
  const { width, type, press } = await show();
  await type(width, "100");
  await press(width, "Escape");
  expect(width.value).toBe("5");
  expect(document.activeElement).toBe(document.body);
  expect(useErrorDialog.getState().error).toBeNull();
});

it("selects the number when clicked, and then lets the cursor move", async () => {
  const { width } = await show();
  const click = () => new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  await act(async () => void expect(width.dispatchEvent(click())).toBe(false));
  expect(width.selectionEnd! - width.selectionStart!).toBe(1);
  expect(width.dispatchEvent(click())).toBe(true);
});

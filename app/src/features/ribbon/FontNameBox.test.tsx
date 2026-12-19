// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const FONTS = vi.hoisted(() => ["Arial", "Arial Black", "Courier New", "Helvetica", "Tahoma", "Times New Roman"]);
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => FONTS) }));

import { FontNameBox } from "./FontNameBox";
import { searchFonts } from "./fontSearch";

let root: Root;
const onPick = vi.fn();
const onCancel = vi.fn();
const input = () => document.querySelector("input")!;
const options = () => [...document.querySelectorAll("li")].map((li) => li.textContent);
const active = () => document.querySelector("li[aria-selected=true]")?.textContent;
const render = (font: string) =>
  act(async () => root.render(<FontNameBox font={font} onPick={onPick} onCancel={onCancel} />));
const press = () =>
  act(async () => {
    input().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  });
const type = (value: string) =>
  act(async () => {
    // React only notices values set through the native setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
const key = (name: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    input().dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }),
    );
  });

beforeEach(async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  onPick.mockClear();
  onCancel.mockClear();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await render("Tahoma");
});

afterEach(() => act(async () => root.unmount()));

it("finds names with the typed text, the ones starting with it first", () => {
  expect(searchFonts(FONTS, "t")).toEqual(["Tahoma", "Times New Roman", "Helvetica"]);
  expect(searchFonts(FONTS, "TIME")).toEqual(["Times New Roman"]);
  expect(searchFonts(FONTS, "new")).toEqual(["Courier New", "Times New Roman"]);
  expect(searchFonts(FONTS, "roman times")).toEqual(["Times New Roman"]);
  expect(searchFonts(FONTS, "  ")).toEqual(FONTS);
  expect(searchFonts(FONTS, "xyz")).toEqual([]);
});

it("finds names typed with a Vietnamese input method on", () => {
  expect(searchFonts(FONTS, "tíme")).toEqual(["Times New Roman"]);
  expect(searchFonts(FONTS, "ảial")).toEqual(["Arial", "Arial Black"]);
  expect(searchFonts(FONTS, "cỏuie")).toEqual(["Courier New"]);
});

it("opens the whole list at the current font, with the name selected", async () => {
  await press();
  expect(options()).toEqual(FONTS);
  expect(active()).toBe("Tahoma");
  expect(input().selectionEnd! - input().selectionStart!).toBe("Tahoma".length);
});

it("narrows the list down while typing and applies the first match on Enter", async () => {
  await press();
  await type("time");
  expect(options()).toEqual(["Times New Roman"]);
  await key("Enter");
  expect(onPick).toHaveBeenCalledExactlyOnceWith("Times New Roman");
  expect(options()).toEqual([]);
});

it("moves with the arrows and stops at both ends", async () => {
  await press();
  await type("arial");
  await key("ArrowUp");
  expect(active()).toBe("Arial");
  await key("ArrowDown");
  await key("ArrowDown");
  expect(active()).toBe("Arial Black");
  await key("Enter");
  expect(onPick).toHaveBeenCalledExactlyOnceWith("Arial Black");
});

it("applies the clicked font", async () => {
  await press();
  await act(async () => document.querySelectorAll("li")[2].click());
  expect(onPick).toHaveBeenCalledExactlyOnceWith("Courier New");
});

it("says when nothing matches and changes nothing", async () => {
  await press();
  await type("xyz");
  expect(document.body.textContent).toContain("Không có phông nào khớp");
  await key("ArrowDown");
  await key("Enter");
  expect(onPick).not.toHaveBeenCalled();
  await type("");
  expect(options()).toEqual(FONTS);
});

it("puts the name back on Escape and when the focus leaves", async () => {
  await press();
  await type("time");
  await key("Escape");
  expect(onCancel).toHaveBeenCalledOnce();
  expect(input().value).toBe("Tahoma");
  expect(options()).toEqual([]);
  await type("time");
  await act(async () => input().blur());
  expect(input().value).toBe("Tahoma");
  expect(options()).toEqual([]);
  expect(onPick).not.toHaveBeenCalled();
});

it("leaves Enter to the input method while it composes", async () => {
  await press();
  await type("time");
  await key("Enter", { isComposing: true });
  expect(onPick).not.toHaveBeenCalled();
});

it("lists a font that only the document has", async () => {
  await render("Phông Lạ");
  await press();
  expect(options()[0]).toBe("Phông Lạ");
  expect(active()).toBe("Phông Lạ");
});

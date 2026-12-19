// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TablePicker } from "./TablePicker";

const onPick = vi.fn();
let root: Root;

beforeEach(async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  onPick.mockClear();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<TablePicker onPick={onPick} />));
});

afterEach(() => act(async () => root.unmount()));

async function type(index: number, value: string) {
  const input = document.querySelectorAll("input")[index];
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const submit = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;

it("inserts the size pointed at", async () => {
  const cell = document.querySelector<HTMLButtonElement>('[aria-label="4 cột × 2 hàng"]')!;
  await act(async () => cell.click());
  expect(onPick).toHaveBeenCalledExactlyOnceWith(2, 4);
});

it("inserts a typed size and refuses impossible ones", async () => {
  await type(0, "12");
  await type(1, "30");
  await act(async () => submit().click());
  expect(onPick).toHaveBeenCalledExactlyOnceWith(30, 12);
  for (const wrong of ["", "0", "64", "2.5", "abc", "-1"]) {
    await type(0, wrong);
    expect(submit().disabled, wrong).toBe(true);
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("63");
  }
});

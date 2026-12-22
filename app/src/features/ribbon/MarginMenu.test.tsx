// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import type { PageSetup } from "../../ipc/types";
import { MARGINS } from "../../shared/document/page";
import { MarginMenu } from "./MarginMenu";

const changeLayout = vi.hoisted(() => vi.fn());
vi.mock("../../shared/state/region", () => ({ changeLayout }));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const page: PageSetup = {
  width: 11906, height: 16838, ...MARGINS.normal,
  gutter: 0, headerDistance: 708, footerDistance: 708, titlePage: false, numberFormat: "decimal",
};

beforeEach(() => changeLayout.mockClear());

async function show() {
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(() => act(() => root.unmount()));
  const close = vi.fn();
  await act(async () => root.render(<MarginMenu page={page} close={close} />));
  /** Top, bottom, left, right. */
  const submit = async (values: string[]) => {
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      container.querySelectorAll("input").forEach((input, i) => {
        if (values[i] === undefined) return;
        set.call(input, values[i]);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    });
    await act(async () => {
      const event = new Event("submit", { bubbles: true, cancelable: true });
      container.querySelector("form")!.dispatchEvent(event);
    });
  };
  return { container, close, submit, error: () => container.querySelector("[role=alert]")?.textContent };
}

const applied = () => changeLayout.mock.calls[0][0]({ page, headers: [] }).page;

it("marks the margins in use and applies another preset", async () => {
  const { container, close } = await show();
  expect(container.querySelector('[aria-pressed="true"]')!.textContent).toContain("Bình thường");
  await act(async () => container.querySelector("button")!.click());
  expect(applied()).toEqual({ ...page, ...MARGINS.office });
  expect(close).toHaveBeenCalled();
});

it("takes decimal commas and leaves the other sides exact", async () => {
  const { submit } = await show();
  await submit(["1,5", "0"]);
  expect(applied()).toEqual({ ...page, marginTop: 850, marginBottom: 0 });
});

it.each([["", "số từ 0"], ["abc", "số từ 0"], ["-1", "số từ 0"], ["99", "tối đa"], ["1e9", "tối đa"]])(
  "refuses %j",
  async (value, message) => {
    const { submit, error, close } = await show();
    await submit([value]);
    expect(error()).toContain(message);
    expect(changeLayout).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  },
);

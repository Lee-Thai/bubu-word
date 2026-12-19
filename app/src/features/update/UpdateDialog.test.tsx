// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { useUi } from "../../shared/state/ui";
import { UpdateDialog } from "./UpdateDialog";

let root: Root;
let replies: Record<string, () => unknown>;
const whenSaved = vi.fn((task: () => Promise<void>) => task());
const text = () => document.querySelector("dialog")?.textContent ?? "";
const click = (label: string) =>
  act(async () => {
    [...document.querySelectorAll("button")].find((b) => b.textContent === label)!.click();
  });
const open = () =>
  act(async () => {
    useUi.setState({ dialog: "update" });
    root.render(<UpdateDialog whenSaved={whenSaved} />);
  });

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  whenSaved.mockClear();
  invoke.mockReset();
  invoke.mockImplementation(async (command: string) => replies[command]?.());
  replies = { app_version: () => "0.1.0" };
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => act(async () => root.unmount()));

const reject = (code: string) => () => Promise.reject({ code, detail: "" });

it("says so when there is nothing new", async () => {
  replies.check_update = () => null;
  await open();
  expect(text()).toContain("Không có gì để cập nhật");
});

it("shows both versions and installs only on request", async () => {
  replies.check_update = () => ({ version: "0.2.0" });
  replies.install_update = () => new Promise(() => {});
  await open();
  expect(text()).toContain("0.1.0");
  expect(text()).toContain("0.2.0");
  expect(invoke).not.toHaveBeenCalledWith("install_update");
  await click("Cập nhật ngay");
  expect(whenSaved).toHaveBeenCalledOnce();
  expect(invoke).toHaveBeenCalledWith("install_update");
  expect(document.querySelectorAll("button")).toHaveLength(0);
});

it("explains failures of the check and of the signature", async () => {
  replies.check_update = reject("network");
  await open();
  expect(text()).toContain("mạng");
  await act(async () => root.render(null));
  replies.check_update = () => ({ version: "0.2.0" });
  replies.install_update = reject("updateSignature");
  await open();
  await click("Cập nhật ngay");
  expect(text()).toContain("chữ ký");
});

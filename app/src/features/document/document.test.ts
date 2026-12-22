// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import type { DocxDocument } from "../../ipc/types";
import { useDocumentStatus } from "../../shared/state/documentStatus";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { documentActions } from "./actions";
import { startAutosave } from "./autosave";
import { useErrorDialog } from "../../shared/state/errorDialog";
import { useDocumentStore } from "./documentStore";
import { suggestName } from "./suggestName";

const doc = (text: string): DocxDocument => ({
  blocks: [
    { type: "paragraph", props: {}, content: [] },
    { type: "paragraph", props: {}, content: [{ type: "text", text, props: {} }] },
  ],
  styles: [],
  tableStyles: [], tablesOutdented: false, defaultTab: 720, spacingAdded: false, numbering: [],
  page: { width: 1, height: 1, marginTop: 0, marginRight: 0, marginBottom: 0, marginLeft: 0,
    gutter: 0, headerDistance: 0, footerDistance: 0, titlePage: false, numberFormat: "decimal" },
  headers: [], evenAndOdd: false,
});

const replies: Record<string, unknown> = {};
const calls = () => invoke.mock.calls.map(([command]) => command);
const status = useDocumentStatus.getState;
const until = (check: () => unknown) => vi.waitFor(() => expect(check()).toBeTruthy());

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (command: string) => {
    const reply = replies[command];
    if (reply instanceof Error) throw { code: "diskFull", detail: "" };
    return reply ?? null;
  });
  Object.assign(replies, {
    new_document: { name: null, document: doc("") },
    open_document: { name: "Khác", document: doc("Khác") },
    save_document: { name: "Đã lưu" },
  });
  useEditorBridge.setState({ readDocument: () => doc("Hợp đồng") });
  useDocumentStore.setState({ askUnsaved: null, recoverable: null });
  useErrorDialog.setState({ error: null });
  status().reset("Cũ");
});

describe("unsaved changes", () => {
  const answer = async (value: "save" | "discard" | "cancel") => {
    const opening = documentActions.open();
    await until(() => useDocumentStore.getState().askUnsaved);
    useDocumentStore.getState().askUnsaved!(value);
    await opening;
  };

  it("does not ask when nothing changed", async () => {
    await documentActions.open();
    expect(status().name).toBe("Khác");
  });

  it("keeps the document on cancel", async () => {
    status().markChanged();
    await answer("cancel");
    expect(calls()).toEqual([]);
    expect(status()).toMatchObject({ name: "Cũ", dirty: true });
  });

  it("saves first when asked to", async () => {
    status().markChanged();
    await answer("save");
    expect(calls().indexOf("save_document")).toBeLessThan(calls().indexOf("open_document"));
  });

  it("stays when the save dialog is cancelled or saving fails", async () => {
    for (const reply of [null, new Error()]) {
      replies.save_document = reply;
      status().markChanged();
      await answer("save");
      expect(calls()).not.toContain("open_document");
      expect(status().dirty).toBe(true);
    }
    expect(useErrorDialog.getState().error?.message).toMatch(/đầy/);
  });
});

it("stays dirty when the user types while saving", async () => {
  status().markChanged();
  const saving = documentActions.save();
  status().markChanged();
  await saving;
  expect(status()).toMatchObject({ name: "Đã lưu", dirty: true });
  expect(calls()).not.toContain("clear_autosave");
});

it("autosaves ten seconds after an edit, but not after a save", async () => {
  vi.useFakeTimers();
  const stop = startAutosave();
  status().markChanged();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(calls()).toEqual(["autosave"]);
  status().markChanged();
  await documentActions.save();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(calls()).toEqual(["autosave", "save_document", "clear_autosave"]);
  stop();
  vi.useRealTimers();
});

it("suggests a valid file name from the first line", () => {
  expect(suggestName(doc(" Hợp đồng: số 1/2026. "))).toBe("Hợp đồng số 1 2026");
  expect(suggestName(doc(""))).toBe("Tài liệu mới");
});

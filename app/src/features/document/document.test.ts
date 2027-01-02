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
    new_document: { name: null, isOld: false, lost: [], document: doc("") },
    open_document: { name: "Khác", isOld: false, lost: [], document: doc("Khác") },
    save_document: { name: "Đã lưu" },
    open_waiting_file: null,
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

describe("a .doc file", () => {
  const old = { name: "Đơn từ", isOld: true, lost: [], document: doc("Đơn") };

  it("suggests its name for the new file and then counts as a .docx", async () => {
    replies.open_document = old;
    await documentActions.open();
    expect(status()).toMatchObject({ name: "Đơn từ", isOld: true, dirty: false });
    replies.save_document = null;
    await documentActions.save();
    // Cancelled, so there is still no file.
    expect(status().isOld).toBe(true);
    replies.save_document = { name: "Đơn mới" };
    await documentActions.save();
    expect(invoke).toHaveBeenCalledWith(
      "save_document",
      expect.objectContaining({ suggestedName: "Đơn từ", saveAs: false }),
    );
    expect(status()).toMatchObject({ name: "Đơn mới", isOld: false });
  });

  it("only speaks up when something is missing", async () => {
    replies.open_document = old;
    await documentActions.open();
    expect(useErrorDialog.getState().error).toBeNull();
    replies.open_document = { ...old, lost: ["comments", "shapes"] };
    await documentActions.open();
    expect(useErrorDialog.getState().error?.message).toMatch(/bình luận.*hình vẽ.*còn nguyên/);
  });

  it("does not leave its mark on the next document", async () => {
    replies.open_document = old;
    await documentActions.open();
    await documentActions.create();
    expect(status()).toMatchObject({ name: null, isOld: false });
  });
});

describe("a file the system asks for", () => {
  const waiting = { name: "Hợp đồng", isOld: false, lost: [], document: doc("Hợp đồng") };
  const ready = Promise.resolve();

  it("is the first document instead of an empty one", async () => {
    replies.open_waiting_file = waiting;
    await documentActions.start(ready);
    expect(status()).toMatchObject({ name: "Hợp đồng", dirty: false });
    expect(calls()).not.toContain("new_document");
  });

  it("is not there on a plain start", async () => {
    await documentActions.start(ready);
    expect(status().name).toBeNull();
    expect(calls()).toContain("new_document");
  });

  it("leaves an empty document and a message when it cannot be read", async () => {
    replies.open_waiting_file = new Error();
    await documentActions.start(ready);
    expect(calls()).toContain("new_document");
    expect(useErrorDialog.getState().error).not.toBeNull();
  });

  it("asks about unsaved changes first, and keeps them on cancel", async () => {
    replies.open_waiting_file = waiting;
    status().markChanged();
    const opening = documentActions.openWaiting();
    await until(() => useDocumentStore.getState().askUnsaved);
    useDocumentStore.getState().askUnsaved!("cancel");
    await opening;
    expect(calls()).toEqual([]);
    expect(status()).toMatchObject({ name: "Cũ", dirty: true });
  });

  it("takes away the message about the file before", async () => {
    replies.open_waiting_file = new Error();
    await documentActions.openWaiting();
    expect(useErrorDialog.getState().error).not.toBeNull();
    replies.open_waiting_file = waiting;
    await documentActions.openWaiting();
    expect(useErrorDialog.getState().error).toBeNull();
    expect(status().name).toBe("Hợp đồng");
  });

  it("waits for the running action", async () => {
    replies.open_waiting_file = waiting;
    const saving = documentActions.save();
    await documentActions.openWaiting();
    expect(calls()).not.toContain("open_waiting_file");
    await saving;
    await until(() => status().name === "Hợp đồng");
    expect(calls().filter((c) => c === "open_waiting_file")).toHaveLength(1);
  });
});

it("suggests a valid file name from the first line", () => {
  expect(suggestName(doc(" Hợp đồng: số 1/2026. "))).toBe("Hợp đồng số 1 2026");
  expect(suggestName(doc(""))).toBe("Tài liệu mới");
});

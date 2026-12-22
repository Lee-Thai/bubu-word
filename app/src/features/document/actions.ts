import {
  exportText,
  newDocument,
  openDocument,
  saveDocument,
  type OpenedDocument,
} from "../../ipc/document";
import { finishPdf, printDocument, startPdf } from "../../ipc/print";
import { discardRecovery, findRecovery, restoreRecovery } from "../../ipc/recovery";
import { quit } from "../../ipc/system";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useDocumentStatus } from "../../shared/state/documentStatus";
import { showError } from "../../shared/state/errorDialog";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { effectivePage, usePageRoom } from "../../shared/state/pageRoom";
import { leaveRegion } from "../../shared/state/region";
import { cancelAutosave, dropRecoveryCopy, enqueue } from "./autosave";
import { useDocumentStore, type UnsavedAnswer } from "./documentStore";
import { suggestName } from "./suggestName";

/** True while an action runs, so a second shortcut cannot open a second dialog. */
let busy = false;

async function exclusive(task: () => Promise<void>, errorTitle: string) {
  if (busy) return;
  busy = true;
  try {
    await task();
  } catch (error) {
    showError(errorTitle, error);
  } finally {
    busy = false;
  }
}

function show({ name, document }: OpenedDocument, dirty = false) {
  useDocumentInfo.getState().load(document);
  useDocumentStatus.getState().reset(name, dirty);
  useDocumentStore.setState({ document });
}

/** Saves and reports whether the document is now on disk. */
async function save(saveAs: boolean): Promise<boolean> {
  const read = useEditorBridge.getState().readDocument;
  if (!read) return false;
  // Reading may still bring the table of contents up to date.
  const document = read();
  const { revision } = useDocumentStatus.getState();
  cancelAutosave();
  const saved = await enqueue(() =>
    saveDocument({ document, saveAs, suggestedName: suggestName(document) }),
  );
  if (!saved) return false;
  useDocumentStatus.getState().markSaved(saved.name, revision);
  if (!useDocumentStatus.getState().dirty) await dropRecoveryCopy();
  return true;
}

/**
 * Asks about unsaved changes. Resolves to true when it is fine to go on, because there
 * were none, they were saved, or the user gave them up.
 */
async function resolveUnsaved(): Promise<boolean> {
  if (!useDocumentStatus.getState().dirty) return true;
  const answer = await new Promise<UnsavedAnswer>((resolve) =>
    useDocumentStore.setState({ askUnsaved: resolve }),
  );
  useDocumentStore.setState({ askUnsaved: null });
  if (answer === "save") return save(false);
  return answer === "discard";
}

/** Writes a PDF, or goes to the printer when there is no name for a file. */
async function print(suggestedName: string | null) {
  useEditorBridge.getState().updateToc?.();
  const { page: setup } = useDocumentInfo.getState();
  const { layOutHeaders } = useEditorBridge.getState();
  if (!setup || !layOutHeaders) return;
  const { header, footer } = usePageRoom.getState();
  const page = effectivePage(setup, header, footer);
  if (suggestedName === null && useDocumentInfo.getState().headers.length === 0) {
    return printDocument(page);
  }
  const count = await startPdf({ page, suggestedName });
  if (count === null) return;
  const sheets = await layOutHeaders(count);
  try {
    await finishPdf({ page, headers: sheets?.page ?? null });
  } finally {
    sheets?.remove();
  }
}

export const documentActions = {
  create: () =>
    exclusive(async () => {
      if (!(await resolveUnsaved())) return;
      show(await newDocument());
      await dropRecoveryCopy();
    }, vi.document.openFailed),

  open: () =>
    exclusive(async () => {
      if (!(await resolveUnsaved())) return;
      const opened = await openDocument();
      if (!opened) return;
      show(opened);
      await dropRecoveryCopy();
    }, vi.document.openFailed),

  save: () => exclusive(async () => void (await save(false)), vi.document.saveFailed),
  saveAs: () => exclusive(async () => void (await save(true)), vi.document.saveFailed),

  exportText: () =>
    exclusive(async () => {
      const document = useEditorBridge.getState().readDocument?.();
      if (!document) return;
      const { name } = useDocumentStatus.getState();
      await exportText({ document, suggestedName: name ?? suggestName(document) });
    }, vi.document.saveFailed),

  print: () =>
    exclusive(async () => {
      leaveRegion();
      await print(null);
    }, vi.document.printFailed),

  exportPdf: () =>
    exclusive(async () => {
      const document = useEditorBridge.getState().readDocument?.();
      if (!document) return;
      const { name } = useDocumentStatus.getState();
      leaveRegion();
      await print(name ?? suggestName(document));
    }, vi.document.pdfFailed),

  quit: () =>
    exclusive(async () => {
      if (!(await resolveUnsaved())) return;
      await dropRecoveryCopy();
      await quit();
    }, vi.document.saveFailed),

  /** Runs `task` after dealing with unsaved changes. Errors go to the caller. */
  whenSaved: async (task: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    try {
      if (await resolveUnsaved()) await task();
    } finally {
      busy = false;
    }
  },

  /** First document, and the offer to restore one after a crash. */
  start: () =>
    exclusive(async () => {
      show(await newDocument());
      useDocumentStore.setState({ recoverable: await findRecovery() });
    }, vi.document.openFailed),

  restore: () =>
    exclusive(async () => {
      const { recoverable } = useDocumentStore.getState();
      useDocumentStore.setState({ recoverable: null });
      if (recoverable) show(await restoreRecovery(recoverable.id), true);
    }, vi.document.restoreFailed),

  discardRecoverable: () =>
    exclusive(async () => {
      const { recoverable } = useDocumentStore.getState();
      useDocumentStore.setState({ recoverable: null });
      if (recoverable) await discardRecovery(recoverable.id);
    }, vi.document.restoreFailed),
};

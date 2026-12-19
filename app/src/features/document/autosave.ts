import { autosave, clearAutosave } from "../../ipc/recovery";
import { useDocumentStatus } from "../../shared/state/documentStatus";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { suggestName } from "./suggestName";

/** Longest time an edit stays without a recovery copy. */
const DELAY = 10_000;

let timer = 0;
let queue: Promise<unknown> = Promise.resolve();

/** Runs tasks one after another, so a late autosave cannot undo a save or a clear. */
export function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

async function writeCopy() {
  const { dirty, name } = useDocumentStatus.getState();
  const read = useEditorBridge.getState().readDocument;
  if (!dirty || !read) return;
  const document = read();
  await autosave(document, name ?? suggestName(document));
  useDocumentStatus.getState().markAutosaved(new Date());
}

export function cancelAutosave() {
  clearTimeout(timer);
  timer = 0;
}

/** Drops the recovery copy once it is no longer needed. */
export const dropRecoveryCopy = () => {
  cancelAutosave();
  return enqueue(clearAutosave).catch(() => {});
};

/** Watches for edits. Returns a function that stops watching. */
export function startAutosave(): () => void {
  const stop = useDocumentStatus.subscribe((state, previous) => {
    if (state.revision === previous.revision || !state.dirty || timer) return;
    timer = window.setTimeout(() => {
      timer = 0;
      // Not shown to the user: the next edit tries again.
      enqueue(writeCopy).catch(() => {});
    }, DELAY);
  });
  return () => {
    stop();
    cancelAutosave();
  };
}

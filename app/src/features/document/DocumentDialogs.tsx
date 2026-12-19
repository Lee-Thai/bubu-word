import { vi } from "../../shared/i18n/vi";
import { useDocumentStatus } from "../../shared/state/documentStatus";
import { useErrorDialog } from "../../shared/state/errorDialog";
import { Dialog } from "../../shared/ui/Dialog";
import { documentActions } from "./actions";
import { useDocumentStore } from "./documentStore";

function UnsavedDialog() {
  const answer = useDocumentStore((s) => s.askUnsaved);
  const name = useDocumentStatus((s) => s.name);
  if (!answer) return null;
  const t = vi.document;
  return (
    <Dialog
      title={t.unsavedTitle}
      onClose={() => answer("cancel")}
      actions={
        <>
          <button type="button" className="button" onClick={() => answer("cancel")}>
            {vi.common.cancel}
          </button>
          <button type="button" className="button" onClick={() => answer("discard")}>
            {t.discard}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => answer("save")}
          >
            {t.save}
          </button>
        </>
      }
    >
      <p>{t.unsavedMessage(name ?? t.untitled)}</p>
    </Dialog>
  );
}

function RecoveryDialog() {
  const recoverable = useDocumentStore((s) => s.recoverable);
  if (!recoverable) return null;
  const t = vi.document;
  // Escape keeps the copy on disk: it is offered again at the next start.
  const later = () => useDocumentStore.setState({ recoverable: null });
  return (
    <Dialog
      title={t.recoverTitle}
      onClose={later}
      actions={
        <>
          <button type="button" className="button" onClick={documentActions.discardRecoverable}>
            {t.recoverDiscard}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={documentActions.restore}
          >
            {t.recover}
          </button>
        </>
      }
    >
      <p>
        {t.recoverMessage(
          recoverable.name,
          new Date(recoverable.savedAt).toLocaleString("vi-VN"),
        )}
      </p>
    </Dialog>
  );
}

function ErrorDialog() {
  const error = useErrorDialog((s) => s.error);
  if (!error) return null;
  const close = () => useErrorDialog.setState({ error: null });
  return (
    <Dialog
      title={error.title}
      onClose={close}
      actions={
        <button type="button" className="button button-primary" onClick={close}>
          {vi.common.close}
        </button>
      }
    >
      <p>{error.message}</p>
    </Dialog>
  );
}

export function DocumentDialogs() {
  return (
    <>
      <UnsavedDialog />
      <RecoveryDialog />
      <ErrorDialog />
    </>
  );
}

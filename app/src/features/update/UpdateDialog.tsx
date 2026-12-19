import { useEffect, useState } from "react";
import { checkUpdate, installUpdate } from "../../ipc/update";
import { errorMessage } from "../../shared/i18n/errorMessage";
import { vi } from "../../shared/i18n/vi";
import { useAppVersion } from "../../shared/state/appVersion";
import { useUi } from "../../shared/state/ui";
import { Dialog } from "../../shared/ui/Dialog";

type State =
  | { step: "checking" | "latest" | "installing" }
  | { step: "available"; version: string }
  | { step: "failed"; message: string };

interface Props {
  /** Runs the task once there are no unsaved changes left to lose. */
  whenSaved: (task: () => Promise<void>) => Promise<void>;
}

export function UpdateDialog({ whenSaved }: Props) {
  const open = useUi((s) => s.dialog === "update");
  return open ? <Content whenSaved={whenSaved} /> : null;
}

function Content({ whenSaved }: Props) {
  const setDialog = useUi((s) => s.setDialog);
  const current = useAppVersion();
  const [state, setState] = useState<State>({ step: "checking" });
  const t = vi.update;
  const fail = (error: unknown) => setState({ step: "failed", message: errorMessage(error) });

  useEffect(() => {
    let ignore = false;
    checkUpdate().then(
      (found) => {
        if (ignore) return;
        setState(found ? { step: "available", version: found.version } : { step: "latest" });
      },
      (error) => {
        if (!ignore) fail(error);
      },
    );
    return () => {
      ignore = true;
    };
  }, []);

  const install = () =>
    whenSaved(async () => {
      setState({ step: "installing" });
      await installUpdate();
    }).catch(fail);

  const close = () => setDialog("none");
  const titles = {
    checking: t.checking,
    latest: t.latest,
    available: t.available,
    installing: t.installing,
    failed: t.failed,
  };
  const messages = {
    checking: t.checkingMessage,
    latest: t.latestMessage(current),
    available: state.step === "available" ? t.availableMessage(current, state.version) : "",
    installing: t.installingMessage,
    failed: state.step === "failed" ? state.message : "",
  };

  return (
    <Dialog
      title={titles[state.step]}
      // The installation cannot be stopped half way.
      onClose={() => state.step !== "installing" && close()}
      actions={
        state.step === "available" ? (
          <>
            <button type="button" className="button" onClick={close}>
              {t.later}
            </button>
            <button type="button" className="button button-primary" onClick={install}>
              {t.install}
            </button>
          </>
        ) : (
          state.step !== "installing" && (
            <button type="button" className="button button-primary" onClick={close}>
              {vi.common.close}
            </button>
          )
        )
      }
    >
      <p aria-live="polite">{messages[state.step]}</p>
    </Dialog>
  );
}

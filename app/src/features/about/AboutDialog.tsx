import { vi } from "../../shared/i18n/vi";
import { useAppVersion } from "../../shared/state/appVersion";
import { useUi } from "../../shared/state/ui";
import { Dialog } from "../../shared/ui/Dialog";
import "./about.css";

export function AboutDialog() {
  const { dialog, setDialog } = useUi();
  const version = useAppVersion();
  if (dialog !== "about") return null;
  const t = vi.about;
  return (
    <Dialog
      title={t.title}
      onClose={() => setDialog("none")}
      actions={
        <>
          <button type="button" className="button" onClick={() => setDialog("update")}>
            {vi.menu.checkUpdate}
          </button>
          <button type="button" className="button button-primary" onClick={() => setDialog("none")}>
            {vi.common.close}
          </button>
        </>
      }
    >
      <dl className="about-list">
        <dt>{t.name}</dt>
        <dd>{vi.app.name}</dd>
        <dt>{t.version}</dt>
        <dd>{version}</dd>
        <dt>{t.author}</dt>
        <dd>{vi.app.author}</dd>
      </dl>
    </Dialog>
  );
}

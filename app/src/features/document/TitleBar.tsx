import { vi } from "../../shared/i18n/vi";
import { useDocumentStatus } from "../../shared/state/documentStatus";
import { hasOverlayButtons } from "../../shared/ui/platform";
import "./title-bar.css";

export function TitleBar() {
  const { name, dirty, autosavedAt } = useDocumentStatus();
  const time = autosavedAt?.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return (
    <header
      className="title-bar"
      data-overlay={hasOverlayButtons || undefined}
      data-tauri-drag-region
    >
      <span className="title-name" data-tauri-drag-region>
        {name ? `${name}.docx` : vi.document.untitled}
      </span>
      <span data-tauri-drag-region>
        {time ? vi.document.autosavedAt(time) : dirty ? vi.document.unsaved : ""}
      </span>
    </header>
  );
}

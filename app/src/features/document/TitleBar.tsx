import { vi } from "../../shared/i18n/vi";
import { useDocumentStatus } from "../../shared/state/documentStatus";
import { hasOverlayButtons } from "../../shared/ui/platform";
import "./title-bar.css";

export function TitleBar() {
  const { name, isOld, dirty, autosavedAt } = useDocumentStatus();
  const time = autosavedAt?.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const state = time ? vi.document.autosavedAt(time) : dirty ? vi.document.unsaved : "";
  const parts = [state, isOld ? vi.document.oldFormat : ""];
  return (
    <header
      className="title-bar"
      data-overlay={hasOverlayButtons || undefined}
      data-tauri-drag-region
    >
      <span className="title-name" data-tauri-drag-region>
        {name ? `${name}.${isOld ? "doc" : "docx"}` : vi.document.untitled}
      </span>
      <span data-tauri-drag-region>
        {parts.filter(Boolean).join(" · ")}
      </span>
    </header>
  );
}

import { useEffect } from "react";
import { isCommandKey } from "../shared/ui/platform";

/** Keys like `s` or `shift+s`, pressed together with Cmd or Ctrl. */
export type Shortcuts = Record<string, () => void>;

/** App-wide shortcuts. Pass a constant object. */
export function useShortcuts(shortcuts: Shortcuts) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isCommandKey(e) || e.altKey) return;
      const key = `${e.shiftKey ? "shift+" : ""}${e.key.toLowerCase()}`;
      const run = shortcuts[key];
      if (!run) return;
      e.preventDefault();
      e.stopPropagation();
      // A modal dialog has to be answered first.
      if (!document.querySelector("dialog[open]")) run();
    };
    // Reloading the webview would throw the document away. This runs after the editor,
    // which uses Cmd+R to align right and ignores events that were already handled.
    const blockReload = (e: KeyboardEvent) => {
      if (e.key === "F5" || (isCommandKey(e) && e.key.toLowerCase() === "r")) {
        e.preventDefault();
      }
    };
    // The menu of the webview offers "Reload" as well.
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keydown", blockReload);
    window.addEventListener("contextmenu", onContextMenu);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keydown", blockReload);
      window.removeEventListener("contextmenu", onContextMenu);
    };
  }, [shortcuts]);
}

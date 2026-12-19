const isMac = /Mac/.test(navigator.userAgent);

/** Shortcut label for the current system: `⇧⌘S` on macOS, `Ctrl+Shift+S` elsewhere. */
export function shortcut(key: string, shift = false): string {
  if (isMac) return `${shift ? "⇧" : ""}⌘${key}`;
  return `Ctrl+${shift ? "Shift+" : ""}${key}`;
}

/** True when the native window buttons sit on top of the title bar. */
export const hasOverlayButtons = isMac;

/** The command modifier of the system. */
export const isCommandKey = (e: KeyboardEvent | MouseEvent) => (isMac ? e.metaKey : e.ctrlKey);

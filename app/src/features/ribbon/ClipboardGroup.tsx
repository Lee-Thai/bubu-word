import type { Editor } from "@tiptap/react";
import { readClipboardImage } from "../../ipc/image";
import { readClipboard } from "../../ipc/system";
import { vi } from "../../shared/i18n/vi";
import { useFormatPainter } from "../../shared/state/painter";
import { shortcut } from "../../shared/ui/platform";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

export async function paste(editor: Editor, plain: boolean) {
  const { html, text } = await readClipboard();
  editor.view.focus();
  if (html && !plain) editor.commands.pasteHtml(html);
  else if (text) editor.view.pasteText(text);
  else if (!plain) {
    const pixels = await readClipboardImage();
    if (pixels) editor.commands.insertPixels(pixels);
  }
}

export function ClipboardGroup({ editor }: { editor: Editor }) {
  const painting = useFormatPainter((s) => s.format !== null);
  const stop = useFormatPainter((s) => s.stop);
  // The webview only fills the clipboard from a user action, which a click is.
  const run = (command: "cut" | "copy") => {
    editor.view.focus();
    document.execCommand(command);
  };
  return (
    <RibbonGroup label={vi.ribbon.clipboard}>
      <div className="ribbon-column clipboard-main">
        <RibbonButton
          label={vi.ribbon.paste}
          className="ribbon-outlined"
          onClick={() => paste(editor, false)}
        />
        <button
          type="button"
          className="ribbon-button"
          title={vi.ribbon.formatPainterHint}
          aria-label={vi.ribbon.formatPainter}
          aria-pressed={painting}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (painting ? stop() : editor.commands.pickFormat(false))}
          // Two clicks come first, which switch it on and off again.
          onDoubleClick={() => editor.commands.pickFormat(true)}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden>
            <path d="M3 2.5h10v4H3zM13 4.5h2.5V9H9v2.5M7.8 11.5h2.4v4H7.8z" />
          </svg>
        </button>
      </div>
      <div className="ribbon-column">
        <RibbonButton label={vi.ribbon.cut} onClick={() => run("cut")} />
        <RibbonButton label={vi.ribbon.copy} onClick={() => run("copy")} />
        <button
          type="button"
          className="ribbon-button"
          title={`${vi.ribbon.pastePlain} (${shortcut("V", true)})`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => paste(editor, true)}
        >
          {vi.ribbon.pastePlain}
        </button>
      </div>
    </RibbonGroup>
  );
}

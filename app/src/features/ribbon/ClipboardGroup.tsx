import type { Editor } from "@tiptap/react";
import { readClipboardImage } from "../../ipc/image";
import { readClipboard } from "../../ipc/system";
import { vi } from "../../shared/i18n/vi";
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
  // The webview only fills the clipboard from a user action, which a click is.
  const run = (command: "cut" | "copy") => {
    editor.view.focus();
    document.execCommand(command);
  };
  return (
    <RibbonGroup label={vi.ribbon.clipboard}>
      <RibbonButton
        label={vi.ribbon.paste}
        className="ribbon-outlined"
        onClick={() => paste(editor, false)}
      />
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

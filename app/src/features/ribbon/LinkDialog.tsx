import { useState } from "react";
import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import { formatAddress, linkTarget, parseAddress } from "../../shared/document/links";
import { vi } from "../../shared/i18n/vi";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { useUi } from "../../shared/state/ui";
import { Dialog } from "../../shared/ui/Dialog";

export function openLinkDialog() {
  const { editor } = useEditorBridge.getState();
  if (editor && linkTarget(editor.state)) useUi.getState().setDialog("link");
}

/** Text and address of the link at the cursor, or of a new one. */
function LinkForm({ editor }: { editor: Editor }) {
  const t = vi.link;
  const [target] = useState(() => linkTarget(editor.state));
  const before = target?.link ? formatAddress(target.link) : "";
  const [text, setText] = useState(target?.text ?? "");
  const [address, setAddress] = useState(before);
  const [invalid, setInvalid] = useState(false);

  const close = () => {
    // The page cannot take the focus while the dialog is still there.
    flushSync(() => useUi.getState().setDialog("none"));
    editor.view.focus();
  };

  const apply = () => {
    // Addresses from other programs stay as they are, even those that nobody could type.
    const to = target?.link && address === before ? target.link : parseAddress(address);
    if (!to) return setInvalid(true);
    const shown = text.trim() === "" ? address.trim() : text;
    close();
    editor.commands.applyLink(to, target?.text === null ? null : shown);
  };

  return (
    <Dialog
      title={target?.link ? t.editTitle : t.insertTitle}
      onClose={close}
      actions={
        <>
          {target?.link && (
            <button
              type="button"
              className="button link-remove"
              onClick={() => {
                close();
                editor.commands.removeLink();
              }}
            >
              {t.remove}
            </button>
          )}
          <button type="button" className="button" onClick={close}>
            {vi.common.cancel}
          </button>
          <button type="submit" form="link-form" className="button button-primary">
            {t.apply}
          </button>
        </>
      }
    >
      <form
        id="link-form"
        className="dialog-form"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <label>
          {t.text}
          <input
            value={target?.text === null ? t.selection : text}
            disabled={target?.text === null}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label>
          {t.address}
          <input
            data-first
            value={address}
            placeholder={t.addressHint}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={invalid}
            onChange={(e) => {
              setAddress(e.target.value);
              setInvalid(false);
            }}
          />
        </label>
        {invalid && (
          <p className="dialog-error" role="alert">
            {t.invalid}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function LinkDialog() {
  const open = useUi((s) => s.dialog === "link");
  const editor = useEditorBridge((s) => s.editor);
  return open && editor ? <LinkForm editor={editor} /> : null;
}

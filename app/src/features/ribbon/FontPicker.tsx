import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import { listFonts } from "../../ipc/system";
import { vi } from "../../shared/i18n/vi";
import { Dialog } from "../../shared/ui/Dialog";
import { Popover } from "../../shared/ui/Popover";
import { RibbonButton } from "./RibbonButton";

const SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
// The limits Word has.
const MIN_SIZE = 1;
const MAX_SIZE = 1638;
const FALLBACK_FONTS = ["Arial", "Times New Roman"];

interface Props {
  editor: Editor;
  font: string;
  /** Half-points. */
  size: number;
}

export function FontPicker({ editor, font, size }: Props) {
  const [fonts, setFonts] = useState(FALLBACK_FONTS);
  const points = String(size / 2);
  const [typed, setTyped] = useState(points);
  const [rejected, setRejected] = useState(false);
  const sizeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listFonts().then(setFonts, () => {});
  }, []);
  useEffect(() => setTyped(points), [points]);

  const applySize = (value: string) => {
    const number = Number(value.replace(",", "."));
    if (value.trim() === "" || !(number >= MIN_SIZE && number <= MAX_SIZE)) {
      setTyped(points);
      setRejected(value.trim() !== "");
      return;
    }
    // Sizes go in steps of half a point.
    editor.chain().focus().setRunStyle({ size: Math.round(number * 2) }).run();
  };

  const closeMessage = () => {
    // The field cannot take focus until the modal dialog is gone.
    flushSync(() => setRejected(false));
    sizeInput.current?.focus();
  };

  return (
    <div className="ribbon-row">
      <select
        className="font-name"
        aria-label={vi.ribbon.fontName}
        title={vi.ribbon.fontName}
        value={font}
        onChange={(e) => editor.chain().focus().setRunStyle({ font: e.target.value }).run()}
      >
        {/* A font the document uses may be missing on this computer. */}
        {!fonts.includes(font) && <option value={font}>{font}</option>}
        {fonts.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <input
        ref={sizeInput}
        className="font-size"
        aria-label={vi.ribbon.fontSize}
        title={vi.ribbon.fontSize}
        inputMode="decimal"
        value={typed}
        onFocus={(e) => e.target.select()}
        onMouseDown={(e) => {
          // The click would put a cursor in the number that focusing has just selected.
          if (document.activeElement === e.currentTarget) return;
          e.preventDefault();
          e.currentTarget.focus();
        }}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            // Otherwise the same key press also presses the button of the message.
            e.preventDefault();
            applySize(typed);
          }
          if (e.key === "Escape") {
            setTyped(points);
            editor.commands.focus();
          }
        }}
        onBlur={() => typed !== points && applySize(typed)}
      />
      <Popover label={vi.ribbon.fontSizes} className="ribbon-button font-sizes" button="▾">
        {(close) => (
          <div className="font-size-list">
            {SIZES.map((value) => (
              <RibbonButton
                key={value}
                label={String(value)}
                active={value * 2 === size}
                onClick={() => {
                  applySize(String(value));
                  close();
                }}
              />
            ))}
          </div>
        )}
      </Popover>
      {rejected && (
        <Dialog
          title={vi.ribbon.fontSizeInvalid}
          onClose={closeMessage}
          actions={
            <button type="button" className="button button-primary" onClick={closeMessage}>
              {vi.common.close}
            </button>
          }
        >
          <p>{vi.ribbon.fontSizeRange(MIN_SIZE, MAX_SIZE)}</p>
        </Dialog>
      )}
    </div>
  );
}

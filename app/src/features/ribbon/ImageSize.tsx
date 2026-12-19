import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  EMU_PER_CM,
  type ImageFormat,
  MAX_IMAGE,
  MIN_IMAGE,
} from "../../shared/document/images";
import { vi } from "../../shared/i18n/vi";
import { showMessage } from "../../shared/state/errorDialog";

type Side = "width" | "height";

const cm = (emu: number) =>
  (emu / EMU_PER_CM).toLocaleString("vi-VN", { maximumFractionDigits: 2, useGrouping: false });

/** Width and height of the selected picture. Changing one keeps the proportions. */
export function ImageSize({ editor, image }: { editor: Editor; image: ImageFormat }) {
  const t = vi.image;

  const apply = (side: Side, value: string): boolean => {
    const length = Number(value.trim().replace(",", ".")) * EMU_PER_CM;
    const scale = length / image[side];
    const next = { width: image.width * scale, height: image.height * scale };
    const fits = [next.width, next.height].every((n) => n >= MIN_IMAGE && n <= MAX_IMAGE);
    if (value.trim() === "" || !fits) {
      if (value.trim() !== "") {
        showMessage(t.sizeInvalid, t.sizeRange(cm(MIN_IMAGE), cm(MAX_IMAGE)));
      }
      return false;
    }
    editor.commands.setImageSize(next);
    return true;
  };

  return (
    <div className="ribbon-column">
      {(["width", "height"] as const).map((side) => (
        <SizeField
          key={side}
          label={t[side]}
          value={cm(image[side])}
          onApply={(value) => apply(side, value)}
          // At once. The command waits for a frame, which does not come in a covered window.
          onLeave={() => editor.view.focus()}
        />
      ))}
    </div>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onApply: (value: string) => boolean;
  onLeave: () => void;
}

function SizeField({ label, value, onApply, onLeave }: FieldProps) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);

  /** Set while a key press gives the focus back, so that leaving does not apply again. */
  const done = useRef(false);

  const leave = () => {
    done.current = true;
    onLeave();
    done.current = false;
  };

  const apply = () => {
    if (done.current) return;
    if (typed !== value && !onApply(typed)) setTyped(value);
  };

  return (
    <label className="image-size">
      {label}
      <input
        inputMode="decimal"
        value={typed}
        onMouseDown={(e) => {
          // The click would put a cursor in the number that focusing has just selected.
          if (document.activeElement === e.currentTarget) return;
          e.preventDefault();
          e.currentTarget.focus();
        }}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            // Otherwise the same key press also presses the button of a message.
            e.preventDefault();
            apply();
            leave();
          }
          if (e.key === "Escape") {
            setTyped(value);
            leave();
          }
        }}
        onBlur={apply}
      />
    </label>
  );
}

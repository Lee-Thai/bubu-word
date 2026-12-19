import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { listFonts } from "../../ipc/system";
import { vi } from "../../shared/i18n/vi";

const SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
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

  useEffect(() => {
    listFonts().then(setFonts, () => {});
  }, []);
  useEffect(() => setTyped(points), [points]);

  const applySize = (value: string) => {
    const number = Number(value.replace(",", "."));
    // Word accepts sizes from 1 to 1638 in steps of half a point.
    if (value.trim() === "" || !(number >= 1 && number <= 1638)) {
      setTyped(points);
      return;
    }
    editor.chain().focus().setRunStyle({ size: Math.round(number * 2) }).run();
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
        className="font-size"
        aria-label={vi.ribbon.fontSize}
        title={vi.ribbon.fontSize}
        list="font-sizes"
        inputMode="decimal"
        value={typed}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setTyped(e.target.value);
          // Picking from the list arrives as a change without typing.
          if (!(e.nativeEvent instanceof InputEvent && e.nativeEvent.data !== undefined)) {
            applySize(e.target.value);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") applySize(typed);
          if (e.key === "Escape") {
            setTyped(points);
            editor.commands.focus();
          }
        }}
        onBlur={() => typed !== points && applySize(typed)}
      />
      <datalist id="font-sizes">
        {SIZES.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

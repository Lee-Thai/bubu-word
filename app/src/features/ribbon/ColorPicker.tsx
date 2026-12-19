import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { vi } from "../../shared/i18n/vi";
import { hexToHsv, hsvToHex, parseHex, type Hsv } from "./color";

const STEP = 0.02;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

interface Props {
  /** Six hex digits. */
  initial: string;
  onPick: (color: string) => void;
}

/** Free choice of a color. Built here so it looks the same on macOS and Windows. */
export function ColorPicker({ initial, onPick }: Props) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(initial));
  const [typed, setTyped] = useState(initial);
  const t = vi.ribbon;
  const hex = hsvToHex(hsv);

  const change = (next: Hsv) => {
    setHsv(next);
    setTyped(hsvToHex(next));
  };

  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    const box = e.currentTarget.getBoundingClientRect();
    change({
      ...hsv,
      s: clamp((e.clientX - box.left) / box.width),
      v: 1 - clamp((e.clientY - box.top) / box.height),
    });
  };

  const onKey = (e: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, STEP],
      ArrowDown: [0, -STEP],
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    change({ ...hsv, s: clamp(hsv.s + move[0]), v: clamp(hsv.v + move[1]) });
  };

  return (
    <div className="color-picker">
      <div
        className="color-area"
        role="slider"
        tabIndex={0}
        aria-label={t.colorArea}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`#${hex}`}
        style={{ "--picker-hue": `hsl(${hsv.h} 100% 50%)` } as CSSProperties}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onPointer(e);
        }}
        onPointerMove={onPointer}
        onKeyDown={onKey}
      >
        <span style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }} />
      </div>
      <input
        type="range"
        className="color-hue"
        aria-label={t.hue}
        min={0}
        max={360}
        value={hsv.h}
        onChange={(e) => change({ ...hsv, h: e.target.valueAsNumber })}
      />
      <div className="color-result">
        <span style={{ background: `#${hex}` }} />
        <input
          aria-label={t.hexCode}
          title={t.hexCode}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            const color = parseHex(e.target.value);
            if (color) setHsv(hexToHsv(color));
          }}
          onKeyDown={(e) => e.key === "Enter" && parseHex(typed) && onPick(hex)}
        />
        <button type="button" className="button button-primary" onClick={() => onPick(hex)}>
          {t.applyColor}
        </button>
      </div>
    </div>
  );
}

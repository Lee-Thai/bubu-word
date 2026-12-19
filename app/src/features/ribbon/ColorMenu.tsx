import { useState } from "react";
import { vi } from "../../shared/i18n/vi";
import { ColorPicker } from "./ColorPicker";
import { RibbonButton } from "./RibbonButton";

interface Props {
  clearLabel: string;
  colors: { value: string; css: string; label: string }[];
  columns: number;
  /** Where the free choice starts, as six hex digits. */
  custom: string;
  onPick: (value: string | null) => void;
  /** Gets the freely chosen color. Defaults to `onPick`. */
  onPickCustom?: (color: string) => void;
}

/** A palette, and below it the free choice of a color. */
export function ColorMenu(props: Props) {
  const { clearLabel, colors, columns, custom, onPick, onPickCustom = onPick } = props;
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <div className="palette" style={{ gridTemplateColumns: `repeat(${columns}, auto)` }}>
        <RibbonButton
          label={clearLabel}
          className="palette-clear"
          onClick={() => onPick(null)}
        />
        {colors.map(({ value, css, label }) => (
          <RibbonButton
            key={value}
            label={label}
            className="palette-color"
            onClick={() => onPick(value)}
          >
            <span style={{ background: css }} />
          </RibbonButton>
        ))}
      </div>
      {choosing ? (
        <ColorPicker initial={custom} onPick={onPickCustom} />
      ) : (
        <RibbonButton
          label={vi.ribbon.moreColors}
          className="palette-clear"
          onClick={() => setChoosing(true)}
        />
      )}
    </>
  );
}

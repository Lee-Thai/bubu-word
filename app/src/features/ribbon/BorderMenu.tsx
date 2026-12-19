import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { CurrentBorders, LineChange } from "../../shared/document/tables";
import { vi } from "../../shared/i18n/vi";
import { Popover } from "../../shared/ui/Popover";
import { ColorMenu } from "./ColorMenu";
import { TEXT_COLORS } from "./palette";
import { RibbonButton } from "./RibbonButton";
import { TableIcon } from "./TableIcon";

const PRESETS = ["all", "outer", "inner", "none"] as const;
/** Widths Word offers, in eighths of a point. */
const WIDTHS = [4, 8, 12, 18, 24];

interface Props {
  editor: Editor;
  current: CurrentBorders;
}

/**
 * The buttons that draw borders, and their width and color. They show what the table has
 * now. Picking a width or color changes the lines at once. Without lines it is kept for
 * the next button.
 */
export function BorderMenu({ editor, current }: Props) {
  const t = vi.table;
  const [size, setSize] = useState(4);
  const [color, setColor] = useState<string | null>(null);
  const picked = useRef(false);
  const lineSize = current.line?.size;
  const lineColor = current.line?.color ?? null;

  useEffect(() => {
    if (picked.current || lineSize === undefined) return;
    setSize(lineSize);
    setColor(lineColor);
  }, [lineSize, lineColor]);

  const pick = (change: LineChange) => {
    if (change.size !== undefined) setSize(change.size);
    if (change.color !== undefined) setColor(change.color);
    picked.current = current.preset === "none";
    if (!picked.current) editor.chain().focus().restyleTableBorders(change).run();
  };

  // A file can have widths that are not in the list.
  const widths = WIDTHS.includes(size) ? WIDTHS : [...WIDTHS, size].sort((a, b) => a - b);
  return (
    <div className="ribbon-column">
      <div className="ribbon-row">
        {PRESETS.map((preset) => (
          <RibbonButton
            key={preset}
            label={t.borders[preset]}
            active={current.preset === preset}
            onClick={() => {
              picked.current = false;
              editor
                .chain()
                .focus()
                .setTableBorders(preset, { style: "single", size, color: color ?? undefined })
                .run();
            }}
          >
            <TableIcon lines={preset} />
          </RibbonButton>
        ))}
      </div>
      <div className="ribbon-row">
        <select
          className="border-width"
          aria-label={t.borderWidth}
          title={t.borderWidth}
          value={size}
          onChange={(e) => pick({ size: Number(e.target.value) })}
        >
          {widths.map((w) => (
            <option key={w} value={w}>
              {t.points(w / 8)}
            </option>
          ))}
        </select>
        <Popover
          label={t.borderColor}
          className="ribbon-button"
          button={
            <span
              className="border-sample"
              style={{ borderColor: color ? `#${color}` : undefined }}
            />
          }
        >
          {(close) => (
            <ColorMenu
              clearLabel={vi.ribbon.automatic}
              columns={10}
              colors={TEXT_COLORS.map((c) => ({ value: c, css: `#${c}`, label: `#${c}` }))}
              custom={color ?? "2563EB"}
              onPick={(next) => {
                pick({ color: next });
                close();
              }}
            />
          )}
        </Popover>
      </div>
    </div>
  );
}

import type { Editor } from "@tiptap/react";
import type { CurrentFormat } from "../../shared/document/currentFormat";
import { TWIPS_PER_POINT } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useUi } from "../../shared/state/ui";
import { Popover } from "../../shared/ui/Popover";
import { RibbonButton } from "./RibbonButton";

const LINE_SPACINGS = [1, 1.15, 1.3, 1.5, 2, 2.5, 3];

export function SpacingPopover({ editor, format }: { editor: Editor; format: CurrentFormat }) {
  const t = vi.ribbon;
  const lines = format.line?.rule === "auto" ? format.line.value / 240 : format.line ? 0 : 1;

  const spaceInput = (label: string, key: "spaceBefore" | "spaceAfter") => (
    <label className="spacing-field">
      {label}
      <input
        type="number"
        min={0}
        max={200}
        step={6}
        value={format[key] / TWIPS_PER_POINT}
        onChange={(e) => {
          const points = Math.min(200, Math.max(0, e.target.valueAsNumber || 0));
          editor.commands.setParagraphProps({ [key]: Math.round(points * TWIPS_PER_POINT) });
        }}
      />
    </label>
  );

  return (
    <Popover label={t.spacing} className="ribbon-button" button="↕≡">
      {(close) => (
        <div className="spacing-panel">
          <div className="spacing-lines" role="group" aria-label={t.lineSpacing}>
            {LINE_SPACINGS.map((value) => (
              <RibbonButton
                key={value}
                label={value.toLocaleString("vi-VN")}
                active={Math.abs(lines - value) < 0.01}
                onClick={() => {
                  const line = { value: Math.round(value * 240), rule: "auto" as const };
                  editor.chain().focus().setParagraphProps({ line }).run();
                  close();
                }}
              />
            ))}
          </div>
          {spaceInput(t.spaceBefore, "spaceBefore")}
          {spaceInput(t.spaceAfter, "spaceAfter")}
          <RibbonButton
            label={vi.tabs.open}
            onClick={() => {
              close();
              useUi.getState().setDialog("tabs");
            }}
          />
        </div>
      )}
    </Popover>
  );
}

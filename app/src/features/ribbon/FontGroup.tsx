import type { Editor } from "@tiptap/react";
import type { CurrentFormat } from "../../shared/document/currentFormat";
import { vi } from "../../shared/i18n/vi";
import { Popover } from "../../shared/ui/Popover";
import { FontPicker } from "./FontPicker";
import { HIGHLIGHTS, TEXT_COLORS } from "./palette";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

interface PaletteProps {
  clearLabel: string;
  colors: { value: string; css: string }[];
  onPick: (value: string | null) => void;
}

function Palette({ clearLabel, colors, onPick }: PaletteProps) {
  return (
    <div className="palette">
      <RibbonButton
        label={clearLabel}
        className="palette-clear"
        onClick={() => onPick(null)}
      />
      {colors.map(({ value, css }) => (
        <RibbonButton
          key={value}
          label={value}
          className="palette-color"
          onClick={() => onPick(value)}
        >
          <span style={{ background: css }} />
        </RibbonButton>
      ))}
    </div>
  );
}

export function FontGroup({ editor, format }: { editor: Editor; format: CurrentFormat }) {
  const t = vi.ribbon;
  const chain = () => editor.chain().focus();
  return (
    <RibbonGroup label={t.font}>
      <div className="ribbon-column">
        <FontPicker editor={editor} font={format.font} size={format.size} />
        <div className="ribbon-row">
          <RibbonButton
            label={t.bold}
            active={format.bold}
            onClick={() => chain().toggleCharacter("bold").run()}
          >
            <b>B</b>
          </RibbonButton>
          <RibbonButton
            label={t.italic}
            active={format.italic}
            onClick={() => chain().toggleCharacter("italic").run()}
          >
            <i>I</i>
          </RibbonButton>
          <RibbonButton
            label={t.underline}
            active={format.underline}
            onClick={() => chain().toggleUnderline().run()}
          >
            <u>U</u>
          </RibbonButton>
          <RibbonButton
            label={t.strike}
            active={format.strike}
            onClick={() => chain().toggleCharacter("strike").run()}
          >
            <s>S</s>
          </RibbonButton>
          <RibbonButton
            label={t.superscript}
            active={format.vertAlign === "super"}
            onClick={() => chain().toggleVertAlign("super").run()}
          >
            x²
          </RibbonButton>
          <RibbonButton
            label={t.subscript}
            active={format.vertAlign === "sub"}
            onClick={() => chain().toggleVertAlign("sub").run()}
          >
            x₂
          </RibbonButton>
          <Popover
            label={t.color}
            className="ribbon-button"
            button={
              <b
                className="color-sample"
                style={{ borderColor: format.color ? `#${format.color}` : undefined }}
              >
                A
              </b>
            }
          >
            {(close) => (
              <Palette
                clearLabel={t.automatic}
                colors={TEXT_COLORS.map((c) => ({ value: c, css: `#${c}` }))}
                onPick={(color) => {
                  chain().setRunStyle({ color }).run();
                  close();
                }}
              />
            )}
          </Popover>
          <Popover
            label={t.highlight}
            className="ribbon-button"
            button={<span className="highlight-sample">ab</span>}
          >
            {(close) => (
              <Palette
                clearLabel={t.noHighlight}
                colors={HIGHLIGHTS.map((h) => ({ value: h, css: `var(--highlight-${h})` }))}
                onPick={(highlight) => {
                  chain().setRunStyle({ highlight }).run();
                  close();
                }}
              />
            )}
          </Popover>
          <RibbonButton
            label={t.clearFormatting}
            onClick={() => chain().clearFormatting().run()}
          >
            A⌫
          </RibbonButton>
        </div>
      </div>
    </RibbonGroup>
  );
}

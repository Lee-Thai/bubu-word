import type { Editor } from "@tiptap/react";
import type { CurrentFormat } from "../../shared/document/currentFormat";
import { vi } from "../../shared/i18n/vi";
import { Popover } from "../../shared/ui/Popover";
import { FontPicker } from "./FontPicker";
import { ColorMenu } from "./ColorMenu";
import { HIGHLIGHTS, TEXT_COLORS } from "./palette";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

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
              <ColorMenu
                clearLabel={t.automatic}
                columns={10}
                colors={TEXT_COLORS.map((c) => ({ value: c, css: `#${c}`, label: `#${c}` }))}
                custom={format.color ?? "DC2626"}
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
              <ColorMenu
                clearLabel={t.noHighlight}
                columns={5}
                colors={HIGHLIGHTS.map((h) => ({
                  value: h,
                  css: `var(--highlight-${h})`,
                  label: t.highlights[h],
                }))}
                custom={format.shading ?? "FFD966"}
                onPick={(highlight) => {
                  chain().setRunStyle({ highlight, shading: null }).run();
                  close();
                }}
                // .docx has no free highlight colors. A shading looks the same.
                onPickCustom={(shading) => {
                  chain().setRunStyle({ highlight: null, shading }).run();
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

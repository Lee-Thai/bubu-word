import type { Editor } from "@tiptap/react";
import type { Align } from "../../ipc/types";
import type { CurrentFormat } from "../../shared/document/currentFormat";
import { vi } from "../../shared/i18n/vi";
import { RibbonButton, RibbonGroup } from "./RibbonButton";
import { SpacingPopover } from "./SpacingPopover";

const ALIGNMENTS: Align[] = ["left", "center", "right", "justify"];

export function ParagraphGroup({ editor, format }: { editor: Editor; format: CurrentFormat }) {
  const t = vi.ribbon;
  const chain = () => editor.chain().focus();
  return (
    <RibbonGroup label={t.paragraph}>
      <div className="ribbon-column">
        <div className="ribbon-row">
          <RibbonButton
            label={t.bulletList}
            active={format.list !== null && format.listIsBullet}
            onClick={() => chain().toggleDocList("bullet").run()}
          >
            •≡
          </RibbonButton>
          <RibbonButton
            label={t.numberedList}
            active={format.list !== null && !format.listIsBullet}
            onClick={() => chain().toggleDocList("decimal").run()}
          >
            1≡
          </RibbonButton>
          <RibbonButton label={t.outdent} onClick={() => chain().changeIndent(-1).run()}>
            ⇤
          </RibbonButton>
          <RibbonButton label={t.indent} onClick={() => chain().changeIndent(1).run()}>
            ⇥
          </RibbonButton>
          <SpacingPopover editor={editor} format={format} />
        </div>
        <div className="ribbon-row">
          {ALIGNMENTS.map((align) => (
            <RibbonButton
              key={align}
              label={t[align]}
              active={format.align === align}
              onClick={() => chain().setParagraphProps({ align }).run()}
            />
          ))}
        </div>
      </div>
    </RibbonGroup>
  );
}

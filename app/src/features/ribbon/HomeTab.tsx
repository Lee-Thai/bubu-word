import type { Editor } from "@tiptap/react";
import type { CurrentFormat } from "../../shared/document/currentFormat";
import { vi } from "../../shared/i18n/vi";
import { useUi } from "../../shared/state/ui";
import { ClipboardGroup } from "./ClipboardGroup";
import { FontGroup } from "./FontGroup";
import { ParagraphGroup } from "./ParagraphGroup";
import { RibbonButton, RibbonGroup } from "./RibbonButton";
import { StylesGroup } from "./StylesGroup";

export function HomeTab({ editor, format }: { editor: Editor; format: CurrentFormat }) {
  const setFindPanel = useUi((s) => s.setFindPanel);
  const chain = () => editor.chain().focus();
  return (
    <>
      <ClipboardGroup editor={editor} />
      <FontGroup editor={editor} format={format} />
      <ParagraphGroup editor={editor} format={format} />
      <StylesGroup editor={editor} format={format} />
      <RibbonGroup label={vi.ribbon.editing}>
        <div className="ribbon-column">
          <div className="ribbon-row">
            <RibbonButton label={vi.ribbon.undo} onClick={() => chain().undo().run()} />
            <RibbonButton label={vi.ribbon.redo} onClick={() => chain().redo().run()} />
          </div>
          <div className="ribbon-row">
            <RibbonButton
              label={vi.find.find}
              className="ribbon-outlined"
              onClick={() => setFindPanel("find")}
            />
            <RibbonButton
              label={vi.find.replace}
              className="ribbon-outlined"
              onClick={() => setFindPanel("replace")}
            />
            <RibbonButton
              label={vi.ribbon.selectAll}
              onClick={() => chain().selectAll().run()}
            />
          </div>
        </div>
      </RibbonGroup>
    </>
  );
}

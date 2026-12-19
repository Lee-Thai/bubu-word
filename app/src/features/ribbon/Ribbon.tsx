import { vi } from "../../shared/i18n/vi";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { useUi } from "../../shared/state/ui";
import { ClipboardGroup } from "./ClipboardGroup";
import { FontGroup } from "./FontGroup";
import { ParagraphGroup } from "./ParagraphGroup";
import { RibbonButton, RibbonGroup } from "./RibbonButton";
import { StylesGroup } from "./StylesGroup";
import { useFormat } from "./useFormat";
import "./ribbon.css";

/** The home tab. Other tabs arrive in later phases. */
export function Ribbon() {
  const editor = useEditorBridge((s) => s.editor);
  const format = useFormat(editor);
  const setFindPanel = useUi((s) => s.setFindPanel);
  if (!editor || !format) return <div className="ribbon" />;
  const chain = () => editor.chain().focus();
  return (
    <div className="ribbon" role="toolbar" aria-label={vi.menu.home}>
      <ClipboardGroup editor={editor} />
      <FontGroup editor={editor} format={format} />
      <ParagraphGroup editor={editor} format={format} />
      <StylesGroup editor={editor} format={format} />
      <RibbonGroup label={vi.ribbon.editing}>
        <div className="ribbon-column">
          <div className="ribbon-row">
            <RibbonButton label={vi.ribbon.undo} onClick={() => chain().undo().run()}>
              ↶
            </RibbonButton>
            <RibbonButton label={vi.ribbon.redo} onClick={() => chain().redo().run()}>
              ↷
            </RibbonButton>
            <RibbonButton
              label={vi.ribbon.selectAll}
              onClick={() => chain().selectAll().run()}
            />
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
          </div>
        </div>
      </RibbonGroup>
    </div>
  );
}

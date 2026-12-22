import type { Editor } from "@tiptap/react";
import type { EditorState } from "@tiptap/pm/state";
import { pickImage } from "../../ipc/image";
import { linkTarget } from "../../shared/document/links";
import { canBreakPage } from "../../shared/document/selection";
import { vi } from "../../shared/i18n/vi";
import { showError } from "../../shared/state/errorDialog";
import { useUi } from "../../shared/state/ui";
import { useEditorValue } from "../../shared/state/useEditorValue";
import { shortcut } from "../../shared/ui/platform";
import { Popover } from "../../shared/ui/Popover";
import { ImageIcon } from "./ImageIcon";
import { InsertIcon } from "./InsertIcons";
import { openLinkDialog } from "./LinkDialog";
import { RibbonButton, RibbonGroup } from "./RibbonButton";
import { SymbolPicker } from "./SymbolPicker";
import { TableIcon } from "./TableIcon";
import { TablePicker } from "./TablePicker";

const insertable = (state: EditorState) => ({
  link: linkTarget(state) !== null,
  pageBreak: canBreakPage(state),
});

async function insertImage(editor: Editor) {
  try {
    const picked = await pickImage();
    if (!picked || editor.isDestroyed) return;
    editor.chain().focus().insertImages([picked]).run();
  } catch (error) {
    showError(vi.image.insertFailed, error);
  }
}

export function InsertTab({ editor }: { editor: Editor }) {
  const t = vi.table;
  const able = useEditorValue(editor, insertable);
  return (
    <>
      <RibbonGroup label={t.tables}>
        <Popover
          label={t.insert}
          className="ribbon-button ribbon-large"
          button={
            <>
              <TableIcon lines="all" />
              {t.table}
            </>
          }
        >
          {(close) => (
            <TablePicker
              onPick={(rows, columns) => {
                close();
                // The button may have taken the focus. Without it, the cursor would not
                // follow into the new table.
                editor.view.focus();
                if (editor.chain().focus().insertTable(rows, columns).scrollIntoView().run()) {
                  useUi.getState().setTab("table");
                }
              }}
            />
          )}
        </Popover>
      </RibbonGroup>
      <RibbonGroup label={vi.image.group}>
        <RibbonButton
          label={vi.image.insert}
          className="ribbon-large"
          onClick={() => insertImage(editor)}
        >
          <ImageIcon />
          {vi.image.insert}
        </RibbonButton>
      </RibbonGroup>
      <RibbonGroup label={vi.link.group}>
        <RibbonButton
          label={`${vi.link.insert} (${shortcut("K")})`}
          className="ribbon-large"
          disabled={!able?.link}
          onClick={openLinkDialog}
        >
          <InsertIcon shape="link" />
          {vi.link.insert}
        </RibbonButton>
      </RibbonGroup>
      <RibbonGroup label={vi.symbols.group}>
        <Popover
          label={vi.symbols.insert}
          className="ribbon-button ribbon-large"
          button={
            <>
              <InsertIcon shape="symbol" />
              {vi.symbols.insert}
            </>
          }
        >
          {() => (
            <SymbolPicker
              onPick={(symbol) => editor.chain().focus().insertCharacter(symbol).run()}
            />
          )}
        </Popover>
      </RibbonGroup>
      <RibbonGroup label={vi.breaks.group}>
        <RibbonButton
          label={`${vi.breaks.page} (${shortcut("Enter")})`}
          className="ribbon-large"
          disabled={!able?.pageBreak}
          onClick={() => editor.chain().focus().insertPageBreak().run()}
        >
          <InsertIcon shape="pageBreak" />
          {vi.breaks.page}
        </RibbonButton>
        <RibbonButton
          label={vi.breaks.line}
          className="ribbon-large"
          onClick={() => editor.chain().focus().insertHorizontalLine().run()}
        >
          <InsertIcon shape="line" />
          {vi.breaks.line}
        </RibbonButton>
      </RibbonGroup>
    </>
  );
}

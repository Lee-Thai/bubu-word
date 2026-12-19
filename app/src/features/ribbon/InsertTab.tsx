import type { Editor } from "@tiptap/react";
import { pickImage } from "../../ipc/image";
import { vi } from "../../shared/i18n/vi";
import { showError } from "../../shared/state/errorDialog";
import { useUi } from "../../shared/state/ui";
import { Popover } from "../../shared/ui/Popover";
import { ImageIcon } from "./ImageIcon";
import { RibbonButton, RibbonGroup } from "./RibbonButton";
import { TableIcon } from "./TableIcon";
import { TablePicker } from "./TablePicker";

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
    </>
  );
}

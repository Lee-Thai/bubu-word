import type { Editor } from "@tiptap/react";
import { vi } from "../../shared/i18n/vi";
import { useUi } from "../../shared/state/ui";
import { Popover } from "../../shared/ui/Popover";
import { RibbonGroup } from "./RibbonButton";
import { TableIcon } from "./TableIcon";
import { TablePicker } from "./TablePicker";

export function InsertTab({ editor }: { editor: Editor }) {
  const t = vi.table;
  return (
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
  );
}

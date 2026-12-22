import type { Editor } from "@tiptap/react";
import type { Align, CellAlign } from "../../ipc/types";
import type { TableFormat } from "../../shared/document/tables";
import { vi } from "../../shared/i18n/vi";
import { Popover } from "../../shared/ui/Popover";
import { BorderMenu } from "./BorderMenu";
import { ColorMenu } from "./ColorMenu";
import { TEXT_COLORS } from "./palette";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

const VERTICAL: CellAlign[] = ["top", "center", "bottom"];
const HORIZONTAL: Align[] = ["left", "center", "right", "justify"];

interface Props {
  editor: Editor;
  table: TableFormat;
  align: Align;
}

/** Tools for the table at the cursor. */
export function TableTab({ editor, table, align }: Props) {
  const t = vi.table;
  const chain = () => editor.chain().focus();
  return (
    <>
      <RibbonGroup label={t.rowsAndColumns}>
        <div className="ribbon-column">
          <div className="ribbon-row">
            <RibbonButton label={t.rowAbove} onClick={() => chain().addTableRow("above").run()} />
            <RibbonButton label={t.rowBelow} onClick={() => chain().addTableRow("below").run()} />
          </div>
          <div className="ribbon-row">
            <RibbonButton label={t.columnLeft} onClick={() => chain().addTableColumn("left").run()} />
            <RibbonButton
              label={t.columnRight}
              onClick={() => chain().addTableColumn("right").run()}
            />
          </div>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.remove}>
        <div className="ribbon-column">
          <div className="ribbon-row">
            <RibbonButton label={t.deleteRow} onClick={() => chain().deleteTableRow().run()} />
            <RibbonButton label={t.deleteColumn} onClick={() => chain().deleteTableColumn().run()} />
          </div>
          <RibbonButton label={t.deleteTable} onClick={() => chain().deleteTable().run()} />
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.cells}>
        <div className="ribbon-column">
          <div className="ribbon-row">
            <RibbonButton
              label={t.merge}
              disabled={!table.canMerge}
              onClick={() => chain().mergeTableCells().run()}
            />
            <RibbonButton
              label={t.split}
              disabled={!table.canSplit}
              onClick={() => chain().splitTableCell().run()}
            />
          </div>
          <RibbonButton label={t.evenColumns} onClick={() => chain().evenTableColumns().run()} />
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.alignment}>
        <div className="ribbon-column">
          <div className="ribbon-row">
            {VERTICAL.map((value) => (
              <RibbonButton
                key={value}
                label={t.vertical[value]}
                active={table.vAlign === value}
                onClick={() => chain().setCellAlign(value).run()}
              />
            ))}
          </div>
          <div className="ribbon-row">
            {HORIZONTAL.map((value) => (
              <RibbonButton
                key={value}
                label={vi.ribbon[value]}
                active={align === value}
                onClick={() => chain().setParagraphProps({ align: value }).run()}
              />
            ))}
          </div>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.acrossPages}>
        <div className="ribbon-column">
          <div className="ribbon-row">
            <RibbonButton
              label={t.repeatHeader}
              hint={table.canRepeat ? t.repeatHeaderHint : t.repeatHeaderOnlyFirst}
              active={table.header}
              disabled={!table.canRepeat}
              onClick={() => chain().toggleHeaderRows().run()}
            />
          </div>
          <div className="ribbon-row">
            <RibbonButton
              label={t.splitRows}
              hint={t.splitRowsHint}
              active={table.rowsSplit}
              onClick={() => chain().toggleRowSplit().run()}
            />
          </div>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.borderGroup}>
        <BorderMenu editor={editor} current={table.borders} />
      </RibbonGroup>
      <RibbonGroup label={t.shading}>
        <Popover
          label={t.shading}
          className="ribbon-button"
          button={
            <span
              className="shading-sample"
              style={{ background: table.shading ? `#${table.shading}` : undefined }}
            />
          }
        >
          {(close) => (
            <ColorMenu
              clearLabel={t.noShading}
              columns={10}
              colors={TEXT_COLORS.map((c) => ({ value: c, css: `#${c}`, label: `#${c}` }))}
              custom={table.shading ?? "DBEAFE"}
              onPick={(color) => {
                chain().setCellShading(color).run();
                close();
              }}
            />
          )}
        </Popover>
      </RibbonGroup>
    </>
  );
}

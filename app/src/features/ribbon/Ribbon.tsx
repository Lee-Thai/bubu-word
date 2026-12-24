import { imageFormat } from "../../shared/document/images";
import { tableFormat } from "../../shared/document/tables";
import { vi } from "../../shared/i18n/vi";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { useEditorValue } from "../../shared/state/useEditorValue";
import { useRegion } from "../../shared/state/region";
import { useUi } from "../../shared/state/ui";
import { HomeTab } from "./HomeTab";
import { ImageTab } from "./ImageTab";
import { InsertTab } from "./InsertTab";
import { LayoutTab } from "./LayoutTab";
import { ReferencesTab } from "./ReferencesTab";
import { RegionTab } from "./RegionTab";
import { TableTab } from "./TableTab";
import { useFormat } from "./useFormat";
import "./ribbon.css";
import "./table-tools.css";
import "./image-tools.css";
import "./insert-tools.css";
import "./layout-tools.css";

/** The tools of the open tab. Further tabs arrive with their features. */
export function Ribbon() {
  const editor = useEditorBridge((s) => s.editor);
  const tab = useUi((s) => s.tab);
  const region = useRegion((s) => s.active);
  const format = useFormat(editor);
  const table = useEditorValue(editor, tableFormat);
  const image = useEditorValue(editor, imageFormat);
  if (!editor || !format) return <div className="ribbon" />;
  return (
    <div className="ribbon" role="toolbar" aria-label={vi.menu[tab]}>
      {tab === "insert" ? (
        <InsertTab editor={editor} />
      ) : tab === "table" && table ? (
        <TableTab editor={editor} table={table} align={format.align} />
      ) : tab === "image" && image ? (
        <ImageTab editor={editor} image={image} align={format.align} />
      ) : tab === "layout" ? (
        <LayoutTab editor={editor} />
      ) : tab === "references" ? (
        <ReferencesTab />
      ) : tab === "region" && region ? (
        <RegionTab editor={editor} active={region} />
      ) : (
        <HomeTab editor={editor} format={format} />
      )}
    </div>
  );
}

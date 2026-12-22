import { useState } from "react";
import type { EditorState } from "@tiptap/pm/state";
import { currentToc, DEFAULT_LEVELS, levelsOf, MAX_LEVELS } from "../../shared/document/toc";
import { vi } from "../../shared/i18n/vi";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { showMessage } from "../../shared/state/errorDialog";
import { useEditorValue } from "../../shared/state/useEditorValue";
import { useRegion } from "../../shared/state/region";
import { LayoutIcon } from "./LayoutIcon";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

/** Levels of the table of contents, or 0 when there is none. */
const tocLevels = (state: EditorState) => {
  const toc = currentToc(state);
  return toc ? levelsOf(toc.node.attrs.code)[1] : 0;
};

/** The table of contents. It follows the headings by itself, so there is no update button. */
export function ReferencesTab() {
  const editor = useEditorBridge((s) => s.body);
  const inRegion = useRegion((s) => s.active !== null);
  const shown = useEditorValue(editor, tocLevels) ?? 0;
  const [wanted, setWanted] = useState(DEFAULT_LEVELS);
  if (!editor) return null;
  const t = vi.toc;
  const levels = shown || wanted;
  const choices = Array.from({ length: Math.max(MAX_LEVELS, levels) }, (_, i) => i + 1);

  const insert = () => {
    if (!editor.chain().focus().insertToc(levels).scrollIntoView().run()) {
      showMessage(t.noHeadings, t.noHeadingsHelp);
    }
  };
  return (
    <RibbonGroup label={t.group}>
      <RibbonButton
        label={shown ? t.exists : t.insert}
        className="ribbon-large"
        disabled={shown > 0 || inRegion}
        onClick={insert}
      >
        <LayoutIcon shape="toc" />
        {t.insert}
      </RibbonButton>
      <label className="toc-levels">
        {t.levels}
        <select
          value={levels}
          disabled={inRegion}
          onChange={(e) => {
            const next = Number(e.target.value);
            setWanted(next);
            if (shown) editor.chain().focus().setTocLevels(next).run();
          }}
        >
          {choices.map((level) => (
            <option key={level} value={level}>
              {t.upTo(level)}
            </option>
          ))}
        </select>
      </label>
      <RibbonButton
        label={t.remove}
        className="ribbon-large"
        disabled={!shown || inRegion}
        onClick={() => editor.chain().focus().removeToc().run()}
      >
        <LayoutIcon shape="close" />
        {t.remove}
      </RibbonButton>
    </RibbonGroup>
  );
}

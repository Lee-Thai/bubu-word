import type { Editor } from "@tiptap/react";
import { canBreakSection } from "../../shared/document/selection";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useEditorValue } from "../../shared/state/useEditorValue";
import { Popover } from "../../shared/ui/Popover";
import { LayoutIcon } from "./LayoutIcon";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

/** Divides the document into parts with paper of their own. */
export function SectionGroup({ editor }: { editor: Editor }) {
  const able = useEditorValue(editor, canBreakSection);
  const section = useDocumentInfo((s) => s.section);
  const count = useDocumentInfo((s) => s.sections.length);
  const t = vi.sections;
  return (
    <RibbonGroup label={t.group}>
      <Popover
        label={t.insert}
        className="ribbon-button ribbon-large"
        button={
          <>
            <LayoutIcon shape="section" />
            {t.insert}
          </>
        }
      >
        {(close) => {
          const run = (change: () => void) => () => {
            close();
            change();
          };
          return (
            <div className="layout-menu section-menu">
              {count > 1 && <h2>{t.current(section + 1, count)}</h2>}
              {(["nextPage", "continuous"] as const).map((start) => (
                <RibbonButton
                  key={start}
                  label={t[start]}
                  className="layout-option"
                  disabled={!able}
                  onClick={run(() => editor.chain().focus().insertSectionBreak(start).run())}
                >
                  <strong>{t[start]}</strong>
                  <span>{t[`${start}Help`]}</span>
                </RibbonButton>
              ))}
              {count > 1 && (
                <RibbonButton
                  label={t.remove}
                  className="layout-option"
                  onClick={run(() => editor.chain().focus().removeSectionBreak().run())}
                >
                  <strong>{t.remove}</strong>
                  <span>{t.removeHelp}</span>
                </RibbonButton>
              )}
              <p>{t.hint}</p>
            </div>
          );
        }}
      </Popover>
    </RibbonGroup>
  );
}

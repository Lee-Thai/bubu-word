import type { Editor } from "@tiptap/react";
import type { CurrentFormat } from "../../shared/document/currentFormat";
import { vi } from "../../shared/i18n/vi";
import { styleByName, useDocumentInfo } from "../../shared/state/documentInfo";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

const t = vi.ribbon;

const STYLES = [
  { name: "heading 1", label: t.heading1, className: "style-heading1" },
  { name: "heading 2", label: t.heading2, className: "style-heading2" },
  { name: "heading 3", label: t.heading3, className: "style-heading2" },
  { name: "heading 4", label: t.heading4, className: "style-heading2 style-quote" },
  { name: "heading 5", label: t.heading5, className: "" },
  { name: "heading 6", label: t.heading6, className: "style-quote" },
  { name: "Quote", label: t.quote, className: "style-quote" },
];

export function StylesGroup({ editor, format }: { editor: Editor; format: CurrentFormat }) {
  const styles = useDocumentInfo((s) => s.styles);
  const normal = styles.find((s) => s.isDefault && s.kind === "paragraph");
  const items = [
    { label: t.normal, className: "", style: normal },
    ...STYLES.map((s) => ({ ...s, style: styleByName(styles, s.name) })),
  ];
  return (
    <RibbonGroup label={t.styles}>
      <div className="style-grid">
        {items.map(
          ({ label, className, style }) =>
            style && (
              <RibbonButton
                key={label}
                label={label}
                className={`style-card ${className}`}
                active={format.styleId === style.id}
                onClick={() => editor.chain().focus().setParagraphStyle(style.id).run()}
              />
            ),
        )}
      </div>
    </RibbonGroup>
  );
}

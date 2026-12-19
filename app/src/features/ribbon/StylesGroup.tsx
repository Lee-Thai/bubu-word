import type { Editor } from "@tiptap/react";
import type { CurrentFormat } from "../../shared/document/currentFormat";
import { vi } from "../../shared/i18n/vi";
import { styleByName, useDocumentInfo } from "../../shared/state/documentInfo";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

const STYLES = [
  { name: "heading 1", label: vi.ribbon.heading1, className: "style-heading1" },
  { name: "heading 2", label: vi.ribbon.heading2, className: "style-heading2" },
  { name: "Quote", label: vi.ribbon.quote, className: "style-quote" },
];

export function StylesGroup({ editor, format }: { editor: Editor; format: CurrentFormat }) {
  const styles = useDocumentInfo((s) => s.styles);
  const normal = styles.find((s) => s.isDefault && s.kind === "paragraph");
  const items = [
    { label: vi.ribbon.normal, className: "", style: normal },
    ...STYLES.map((s) => ({ ...s, style: styleByName(styles, s.name) })),
  ];
  return (
    <RibbonGroup label={vi.ribbon.styles}>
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
    </RibbonGroup>
  );
}

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { DocxBlock } from "../../../ipc/types";
import { vi } from "../../../shared/i18n/vi";
import { useEditorBridge } from "../../../shared/state/editorBridge";
import { useRegion, type RegionRef } from "../../../shared/state/region";
import { contentToBlocks } from "../contentToDocx";
import { docxToContent } from "../docxToContent";
import { regionExtensions } from "../extensions";
import { pasteProps } from "../pasteHtml";
import { refreshTabs } from "../tabs/extension";

interface Props {
  at: RegionRef;
  blocks: DocxBlock[];
  active: boolean;
  /** Others are only there to be measured and printed. */
  shown: boolean;
  style: CSSProperties;
  /** Numbers the page fields show, ready for CSS. */
  numbers: Record<string, string>;
  onChange: () => void;
}

/** One header or footer. Mount it again, with a new `key`, when the document changes it. */
export function RegionEditor({ at, blocks, active, shown, style, numbers, onChange }: Props) {
  const { region, pages } = at;
  const changed = useRef(false);
  const editor = useEditor({
    extensions: useMemo(() => regionExtensions(`${region}-${pages}`), [region, pages]),
    content: docxToContent({ blocks }),
    editable: active,
    enableContentCheck: true,
    onContentError: ({ error }) => {
      throw error;
    },
    enableInputRules: false,
    enablePasteRules: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "doc-content",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": vi.regions.names[region],
        lang: "vi",
        spellcheck: "false",
      },
      ...pasteProps,
    },
    onUpdate: () => {
      changed.current = true;
      onChange();
    },
  });

  useEffect(() => {
    if (!editor || !active) return;
    editor.setEditable(true, false);
    const { use } = useEditorBridge.getState();
    const read = () => (changed.current ? contentToBlocks(editor.getJSON()) : null);
    use(editor);
    useRegion.setState({ read });
    editor.commands.setTextSelection(editor.state.doc.content.size);
    editor.view.focus();
    // The footer is usually far below the place where it was opened from.
    editor.view.dom.closest(".region")?.scrollIntoView({ block: "nearest" });
    return () => {
      if (!editor.isDestroyed) editor.setEditable(false, false);
      // The next header may already have taken over.
      if (useRegion.getState().read === read) useRegion.setState({ read: null });
      if (useEditorBridge.getState().editor === editor) use(null);
    };
  }, [editor, active]);

  const shownNumbers = JSON.stringify(numbers);
  useEffect(() => {
    if (editor) refreshTabs(editor.view);
  }, [editor, shownNumbers]);

  return (
    <div
      className="region"
      data-region={region}
      data-pages={pages}
      data-active={active || undefined}
      data-hidden={!shown || undefined}
      style={{ ...style, ...numbers } as CSSProperties}
    >
      <EditorContent editor={editor} />
    </div>
  );
}

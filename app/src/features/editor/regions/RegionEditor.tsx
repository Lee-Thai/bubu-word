import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { HeaderFooter } from "../../../ipc/types";
import type { PageBox } from "../../../shared/document/pageBoxes";
import { vi } from "../../../shared/i18n/vi";
import { useEditorBridge } from "../../../shared/state/editorBridge";
import { useRegion } from "../../../shared/state/region";
import { contentToBlocks } from "../contentToDocx";
import { docxToContent } from "../docxToContent";
import { regionExtensions } from "../extensions";
import { arrangeFloats } from "../floats/arrange";
import { setPaper } from "../floats/paper";
import { pasteProps } from "../pasteHtml";
import { refreshTabs } from "../tabs/extension";

interface Props {
  header: HeaderFooter;
  /** Index of the section it belongs to. */
  owner: number;
  /** Others are only there to be measured and copied. */
  active: boolean;
  style: CSSProperties;
  /** Numbers the page fields show, ready for CSS. */
  numbers: Record<string, string>;
  /** The page it is on. */
  box: PageBox;
  onChange: () => void;
}

/** One header or footer. Mount it again, with a new `key`, when the document changes it. */
export function RegionEditor({ header, owner, active, style, numbers, box, onChange }: Props) {
  const { region, pages, blocks, part } = header;
  const scope = part ?? `${region}-${pages}-${owner}`;
  const changed = useRef(false);
  const editor = useEditor({
    extensions: useMemo(() => regionExtensions(scope), [scope]),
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

  // Free pictures, such as a logo. Copies on other pages have them in the same place.
  useEffect(() => {
    if (!editor) return;
    const { view } = editor;
    setPaper(view, () => ({ boxes: [box], starts: [-Infinity] }));
    const arrange = () => void arrangeFloats(view);
    arrange();
    const observer = new ResizeObserver(arrange);
    observer.observe(view.dom);
    editor.on("update", arrange);
    return () => {
      observer.disconnect();
      editor.off("update", arrange);
    };
  }, [editor, box]);

  return (
    <div
      className="region"
      data-region={region}
      data-pages={pages}
      data-owner={owner}
      data-active={active || undefined}
      data-hidden={!active || undefined}
      style={{ ...style, ...numbers } as CSSProperties}
    >
      <EditorContent editor={editor} />
    </div>
  );
}

import { useEffect, useRef } from "react";
import type { EditorState } from "@tiptap/pm/state";
import { isInTable } from "@tiptap/pm/tables";
import { AboutDialog } from "../features/about/AboutDialog";
import { documentActions } from "../features/document/actions";
import { startAutosave } from "../features/document/autosave";
import { DocumentDialogs } from "../features/document/DocumentDialogs";
import { useDocumentStore } from "../features/document/documentStore";
import { TitleBar } from "../features/document/TitleBar";
import { DocumentEditor } from "../features/editor/DocumentEditor";
import { FindPanel } from "../features/find-replace/FindPanel";
import { MenuBar, type MenuEntry } from "../features/menu/MenuBar";
import { LinkDialog, openLinkDialog } from "../features/ribbon/LinkDialog";
import { Ribbon } from "../features/ribbon/Ribbon";
import { paste } from "../features/ribbon/ClipboardGroup";
import { Ruler } from "../features/ruler/Ruler";
import { VerticalRuler } from "../features/ruler/VerticalRuler";
import { TabsDialog } from "../features/ruler/TabsDialog";
import { StatusBar } from "../features/status-bar/StatusBar";
import { UpdateDialog } from "../features/update/UpdateDialog";
import { onCloseRequested, onFileWaiting } from "../ipc/system";
import { imageFormat } from "../shared/document/images";
import { useEditorValue } from "../shared/state/useEditorValue";
import { vi } from "../shared/i18n/vi";
import { useDocumentInfo } from "../shared/state/documentInfo";
import { useDocumentStatus } from "../shared/state/documentStatus";
import { useEditorBridge } from "../shared/state/editorBridge";
import { useRegion } from "../shared/state/region";
import { useUi } from "../shared/state/ui";
import { shortcut } from "../shared/ui/platform";
import { useShortcuts, type Shortcuts } from "./useShortcuts";
import "../shared/ui/ui.css";

const FILE_MENU: MenuEntry[] = [
  { label: vi.menu.new, hint: shortcut("N"), onSelect: documentActions.create },
  { label: vi.menu.open, hint: shortcut("O"), onSelect: documentActions.open },
  { label: vi.menu.save, hint: shortcut("S"), onSelect: documentActions.save },
  { label: vi.menu.saveAs, hint: shortcut("S", true), onSelect: documentActions.saveAs },
  "separator",
  { label: vi.menu.exportPdf, onSelect: documentActions.exportPdf },
  { label: vi.menu.exportText, onSelect: documentActions.exportText },
  { label: vi.menu.print, hint: shortcut("P"), onSelect: documentActions.print },
  "separator",
  { label: vi.menu.exit, hint: shortcut("Q"), onSelect: documentActions.quit },
];

const HELP_MENU: MenuEntry[] = [
  { label: vi.menu.checkUpdate, onSelect: () => useUi.getState().setDialog("update") },
  { label: vi.about.title, onSelect: () => useUi.getState().setDialog("about") },
];

const SHORTCUTS: Shortcuts = {
  n: documentActions.create,
  o: documentActions.open,
  s: documentActions.save,
  "shift+s": documentActions.saveAs,
  p: documentActions.print,
  k: openLinkDialog,
  q: documentActions.quit,
  f: () => useUi.getState().setFindPanel("find"),
  // macOS keeps Cmd+H for hiding the app.
  h: () => useUi.getState().setFindPanel("replace"),
  "shift+h": () => useUi.getState().setFindPanel("replace"),
  "shift+v": () => {
    const { editor } = useEditorBridge.getState();
    if (editor) paste(editor, true);
  },
};

const isImageSelected = (state: EditorState) => imageFormat(state) !== null;

export function App() {
  const document = useDocumentStore((s) => s.document);
  const token = useDocumentInfo((s) => s.token);
  const zoom = useUi((s) => s.zoom);
  const editor = useEditorBridge((s) => s.editor);
  const inTable = useEditorValue(editor, isInTable) ?? false;
  const inRegion = useRegion((s) => s.active !== null);
  const inImage = useEditorValue(editor, isImageSelected) ?? false;
  const canvas = useRef<HTMLElement>(null);
  useShortcuts(SHORTCUTS);

  useEffect(() => {
    const waiting = onFileWaiting(documentActions.openWaiting);
    documentActions.start(waiting);
    const stopAutosave = startAutosave();
    const closing = onCloseRequested(documentActions.quit);
    return () => {
      stopAutosave();
      closing.then((stop) => stop());
      waiting.then((stop) => stop());
    };
  }, []);

  return (
    <div className="app-shell">
      <TitleBar />
      <MenuBar file={FILE_MENU} help={HELP_MENU} inTable={inTable} inImage={inImage} inRegion={inRegion} />
      <Ribbon />
      <Ruler canvas={canvas} />
      <div className="app-workspace">
        <VerticalRuler canvas={canvas} />
        <main className="app-canvas" ref={canvas}>
          {document && (
            <DocumentEditor
              key={token}
              document={document}
              zoom={zoom}
              onChange={useDocumentStatus.getState().markChanged}
            />
          )}
        </main>
        <FindPanel />
      </div>
      <StatusBar />
      <LinkDialog />
      <TabsDialog />
      <AboutDialog />
      <UpdateDialog whenSaved={documentActions.whenSaved} />
      <DocumentDialogs />
    </div>
  );
}

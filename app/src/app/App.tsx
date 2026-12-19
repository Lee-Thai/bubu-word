import { useEffect, useRef, useState } from "react";
import { TitleBar } from "../features/document/TitleBar";
import { DocumentEditor } from "../features/editor/DocumentEditor";
import { MenuBar } from "../features/menu/MenuBar";
import { Ribbon } from "../features/ribbon/Ribbon";
import { Ruler } from "../features/ruler/Ruler";
import { StatusBar } from "../features/status-bar/StatusBar";
import { newDocument } from "../ipc/document";
import type { DocxDocument } from "../ipc/types";
import { useDocumentInfo } from "../shared/state/documentInfo";
import { useDocumentStatus } from "../shared/state/documentStatus";
import { useUi } from "../shared/state/ui";
import "../shared/ui/ui.css";

export function App() {
  const [doc, setDoc] = useState<DocxDocument | null>(null);
  const token = useDocumentInfo((s) => s.token);
  const zoom = useUi((s) => s.zoom);
  const canvas = useRef<HTMLElement>(null);

  useEffect(() => {
    newDocument().then(({ document }) => {
      useDocumentInfo.getState().load(document);
      setDoc(document);
    });
  }, []);

  return (
    <div className="app-shell">
      <TitleBar />
      <MenuBar file={[]} help={[]} />
      <Ribbon />
      <Ruler canvas={canvas} />
      <main className="app-canvas" ref={canvas}>
        {doc && (
          <DocumentEditor
            key={token}
            document={doc}
            zoom={zoom}
            onChange={useDocumentStatus.getState().markChanged}
          />
        )}
      </main>
      <StatusBar />
    </div>
  );
}

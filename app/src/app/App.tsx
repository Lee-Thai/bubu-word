import { useEffect, useState } from "react";
import { DocumentEditor } from "../features/editor/DocumentEditor";
import { newDocument } from "../ipc/document";
import type { DocxDocument } from "../ipc/types";
import { useDocumentInfo } from "../shared/state/documentInfo";

export function App() {
  const [doc, setDoc] = useState<DocxDocument | null>(null);
  const token = useDocumentInfo((s) => s.token);

  useEffect(() => {
    newDocument().then(({ document }) => {
      useDocumentInfo.getState().load(document);
      setDoc(document);
    });
  }, []);

  return (
    <main className="app-canvas">
      {doc && <DocumentEditor key={token} document={doc} zoom={1} onChange={() => {}} />}
    </main>
  );
}

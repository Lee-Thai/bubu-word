import { useMemo, useState } from "react";
import { Editor } from "../features/editor/Editor";
import { docxToContent } from "../features/editor/docxToContent";
import { OpenDocumentButton } from "../features/document/OpenDocumentButton";
import type { DocxDocument } from "../ipc/types";
import { vi } from "../shared/i18n/vi";

export function App() {
  const [doc, setDoc] = useState<DocxDocument | null>(null);
  const content = useMemo(() => (doc ? docxToContent(doc) : null), [doc]);

  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>{vi.app.name}</h1>
        <OpenDocumentButton onOpened={setDoc} />
      </header>
      <section className="app-canvas">
        {content ? <Editor content={content} /> : <p>{vi.document.empty}</p>}
      </section>
    </main>
  );
}

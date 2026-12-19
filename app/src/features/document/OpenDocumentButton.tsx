import { useState } from "react";
import { pickAndReadDocx } from "../../ipc/docx";
import type { DocxDocument } from "../../ipc/types";
import { vi } from "../../shared/i18n/vi";

interface Props {
  onOpened: (doc: DocxDocument) => void;
}

export function OpenDocumentButton({ onOpened }: Props) {
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    try {
      const doc = await pickAndReadDocx();
      if (doc) onOpened(doc);
    } catch (e) {
      const message = (e as { message?: string })?.message;
      setError(message ?? vi.document.openFailed);
    }
  }

  return (
    <div className="open-document">
      <button type="button" onClick={handleClick}>
        {vi.document.open}
      </button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

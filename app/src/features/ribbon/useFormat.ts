import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { currentFormat, type CurrentFormat } from "../../shared/document/currentFormat";

/** Formatting at the cursor. Updates only when it really changes. */
export function useFormat(editor: Editor | null): CurrentFormat | null {
  const [format, setFormat] = useState<CurrentFormat | null>(null);

  useEffect(() => {
    if (!editor) {
      setFormat(null);
      return;
    }
    let last = "";
    const update = () => {
      const next = currentFormat(editor.state);
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      setFormat(next);
    };
    update();
    editor.on("transaction", update);
    return () => {
      editor.off("transaction", update);
    };
  }, [editor]);

  return format;
}

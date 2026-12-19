import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { EditorState } from "@tiptap/pm/state";

/**
 * Follows a value computed from the editor. Updates only when the value really changes.
 * `read` has to be the same function on every render.
 */
export function useEditorValue<T>(
  editor: Editor | null,
  read: (state: EditorState) => T,
): T | null {
  const [value, setValue] = useState<T | null>(null);

  useEffect(() => {
    if (!editor) {
      setValue(null);
      return;
    }
    let last = "";
    const update = () => {
      const next = read(editor.state);
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      setValue(next);
    };
    update();
    editor.on("transaction", update);
    return () => {
      editor.off("transaction", update);
    };
  }, [editor, read]);

  return value;
}

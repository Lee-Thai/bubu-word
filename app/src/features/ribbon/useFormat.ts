import type { Editor } from "@tiptap/react";
import { currentFormat } from "../../shared/document/currentFormat";
import { useEditorValue } from "../../shared/state/useEditorValue";

/** Formatting at the cursor. */
export const useFormat = (editor: Editor | null) => useEditorValue(editor, currentFormat);

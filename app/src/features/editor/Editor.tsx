import { useEffect } from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

interface EditorProps {
  content: JSONContent;
}

/** Phase 0 sample editor: shows content with bold, italic and underline. */
export function Editor({ content }: EditorProps) {
  const editor = useEditor({
    extensions: [StarterKit],
    content,
  });

  useEffect(() => {
    editor?.commands.setContent(content);
  }, [editor, content]);

  return <EditorContent editor={editor} className="editor-page" />;
}

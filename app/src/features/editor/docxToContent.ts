import type { JSONContent } from "@tiptap/react";
import type { DocxDocument, DocxRun } from "../../ipc/types";

function runToNode(run: DocxRun): JSONContent[] {
  if (run.text === "") return [];
  const marks: { type: string }[] = [];
  if (run.bold) marks.push({ type: "bold" });
  if (run.italic) marks.push({ type: "italic" });
  if (run.underline) marks.push({ type: "underline" });

  // Soft line breaks inside a run become hard breaks in the editor.
  const nodes: JSONContent[] = [];
  run.text.split("\n").forEach((line, i) => {
    if (i > 0) nodes.push({ type: "hardBreak" });
    if (line !== "") {
      nodes.push({ type: "text", text: line, ...(marks.length ? { marks } : {}) });
    }
  });
  return nodes;
}

/** Converts the document model from Rust into TipTap (ProseMirror) JSON. */
export function docxToContent(doc: DocxDocument): JSONContent {
  return {
    type: "doc",
    content: doc.blocks.map((block) => {
      const content = block.runs.flatMap(runToNode);
      return content.length > 0
        ? { type: "paragraph", content }
        : { type: "paragraph" };
    }),
  };
}

import type { JSONContent } from "@tiptap/react";
import type { DocxBlock, DocxDocument, DocxInline, RunProps } from "../../ipc/types";

const TOGGLES = ["bold", "italic", "strike"] as const;

function marksFor(props: RunProps): NonNullable<JSONContent["marks"]> {
  const marks: NonNullable<JSONContent["marks"]> = [];
  const off = TOGGLES.filter((name) => props[name] === false);
  for (const name of TOGGLES) if (props[name]) marks.push({ type: name });
  if (props.underline) {
    marks.push({ type: "underline", attrs: { style: props.underline } });
  }
  const attrs = {
    font: props.font ?? null,
    size: props.size ?? null,
    color: props.color ?? null,
    highlight: props.highlight ?? null,
    vertAlign: props.vertAlign ?? null,
    charStyle: props.style ?? null,
    extra: props.extra?.length ? props.extra : null,
    off: off.length ? off : null,
  };
  if (Object.values(attrs).some((v) => v !== null)) {
    // Same order as in the schema, which loading does not sort.
    marks.unshift({ type: "runStyle", attrs });
  }
  return marks;
}

function inlineToNodes(inline: DocxInline): JSONContent[] {
  if (inline.type === "opaque") {
    const { kind, xml, text } = inline;
    return [{ type: "opaqueInline", attrs: { kind, xml, text } }];
  }
  const marks = marksFor(inline.props);
  return inline.text.split("\n").flatMap((line, i) => {
    const nodes: JSONContent[] = [];
    if (i > 0) nodes.push({ type: "hardBreak", marks });
    if (line !== "") nodes.push({ type: "text", text: line, marks });
    return nodes;
  });
}

function blockToNode(block: DocxBlock): JSONContent {
  if (block.type === "opaque") {
    const { kind, xml, preview } = block;
    return { type: "opaqueBlock", attrs: { kind, xml, preview } };
  }
  const { extra, ...attrs } = block.props;
  return {
    type: "paragraph",
    attrs: { ...attrs, extra: extra?.length ? extra : null },
    content: block.content.flatMap(inlineToNodes),
  };
}

/** Converts the document model from Rust into editor JSON. */
export function docxToContent(doc: Pick<DocxDocument, "blocks">): JSONContent {
  const content = doc.blocks.map(blockToNode);
  return {
    type: "doc",
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

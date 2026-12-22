import type { Editor } from "@tiptap/react";
import type { EditorState } from "@tiptap/pm/state";
import type { Mark, Node } from "@tiptap/pm/model";
import { paragraphStyle, useDocumentInfo } from "../state/documentInfo";
import { selectedNodes } from "./selection";
import type { Align, ListRef, LineSpacing, RunProps, VertAlign } from "../../ipc/types";

export type Toggle = "bold" | "italic" | "strike";

export interface CurrentFormat {
  styleId: string | null;
  align: Align;
  list: ListRef | null;
  listIsBullet: boolean;
  line: LineSpacing | null;
  spaceBefore: number;
  spaceAfter: number;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  underline: boolean;
  vertAlign: VertAlign | null;
  font: string;
  size: number;
  color: string | null;
  highlight: string | null;
  shading: string | null;
  /** Style formatting switched off by hand. */
  off: Toggle[];
  /** What the styles alone would give. */
  inherited: RunProps;
}

export function marksAtSelection(state: EditorState): readonly Mark[] {
  const { empty, $from } = state.selection;
  if (empty) return state.storedMarks ?? $from.marks();
  let marks: readonly Mark[] | null = null;
  selectedNodes(state.doc, state.selection, (node) => {
    const shows = node.isText || node.type.name === "pageField";
    if (marks === null && shows) marks = node.marks;
    return marks === null;
  });
  return marks ?? $from.marks();
}

export function paragraphAtSelection(state: EditorState): Node | null {
  const { $from } = state.selection;
  if ($from.parent.type.name === "paragraph") return $from.parent;
  let found: Node | null = null;
  selectedNodes(state.doc, state.selection, (node) => {
    if (found === null && node.type.name === "paragraph") found = node;
    return found === null;
  });
  return found;
}

/** List of a paragraph node, whether set directly or by its style. */
export function effectiveList(node: Node): ListRef | null {
  const { styles } = useDocumentInfo.getState();
  const list: ListRef | undefined =
    node.attrs.list ?? paragraphStyle(styles, node.attrs.style)?.paragraph.list;
  return list && list.numId !== 0 ? list : null;
}

export function listLevel(list: ListRef) {
  const def = useDocumentInfo
    .getState()
    .numbering.find((n) => n.numId === list.numId);
  return def?.levels[list.level];
}

/** What the styles alone give a text with these marks. */
export function inheritedRun(styleId: string | null | undefined, marks: readonly Mark[]): RunProps {
  const { styles } = useDocumentInfo.getState();
  const id =
    marks.find((m) => m.type.name === "runStyle")?.attrs.charStyle ??
    marks.find((m) => m.type.name === "link")?.attrs.charStyle;
  const charStyle = styles.find((s) => s.kind === "character" && s.id === id);
  return { ...paragraphStyle(styles, styleId)?.run, ...charStyle?.run };
}

/** Formatting at the start of the selection, with styles taken into account. */
export function currentFormat(state: EditorState): CurrentFormat {
  const { styles } = useDocumentInfo.getState();
  const paragraph = paragraphAtSelection(state);
  const attrs = paragraph?.attrs ?? {};
  const marks = marksAtSelection(state);
  const run = marks.find((m) => m.type.name === "runStyle")?.attrs ?? {};
  const style = paragraphStyle(styles, attrs.style);
  const inherited = inheritedRun(attrs.style, marks);
  const list = paragraph ? effectiveList(paragraph) : null;
  const toggled = (kind: Toggle) =>
    marks.some((m) => m.type.name === kind) ||
    (inherited[kind] === true && !(run.off ?? []).includes(kind));

  return {
    styleId: style?.id ?? null,
    align: attrs.align ?? style?.paragraph.align ?? "left",
    list,
    listIsBullet: list !== null && listLevel(list)?.format === "bullet",
    line: attrs.line ?? style?.paragraph.line ?? null,
    spaceBefore: attrs.spaceBefore ?? style?.paragraph.spaceBefore ?? 0,
    spaceAfter: attrs.spaceAfter ?? style?.paragraph.spaceAfter ?? 0,
    bold: toggled("bold"),
    italic: toggled("italic"),
    strike: toggled("strike"),
    underline: marks.some(
      (m) => m.type.name === "underline" && m.attrs.style !== "none",
    ),
    vertAlign: run.vertAlign ?? null,
    font: run.font ?? inherited.font ?? "",
    size: run.size ?? inherited.size ?? 24,
    color: run.color ?? inherited.color ?? null,
    highlight: run.highlight ?? null,
    shading: run.shading ?? inherited.shading ?? null,
    off: run.off ?? [],
    inherited,
  };
}

export const formatOf = (editor: Editor) => currentFormat(editor.state);

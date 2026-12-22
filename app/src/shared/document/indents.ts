import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { TabStop } from "../../ipc/types";
import { paragraphStyle, useDocumentInfo } from "../state/documentInfo";
import { effectiveList, listLevel, paragraphAtSelection } from "./currentFormat";
import { effectiveTabs } from "./tabs";

export interface Indents {
  left: number;
  right: number;
  /** Of the first line, counted from `left`. */
  first: number;
}

/** Indents of a paragraph, in twips, with its list and style taken into account. */
export function effectiveIndents(node: Node): Indents {
  const { indentLeft, indentRight, indentFirst, style: id } = node.attrs;
  const style = paragraphStyle(useDocumentInfo.getState().styles, id)?.paragraph;
  const list = effectiveList(node);
  const level = list && listLevel(list);
  return {
    left: indentLeft ?? level?.indentLeft ?? style?.indentLeft ?? 0,
    right: indentRight ?? style?.indentRight ?? 0,
    first: indentFirst ?? level?.indentFirst ?? style?.indentFirst ?? 0,
  };
}

/** Indents and tab stops of the first selected paragraph. */
export function rulerFormat(state: EditorState): (Indents & { tabs: TabStop[] }) | null {
  const node = paragraphAtSelection(state);
  return node && { ...effectiveIndents(node), tabs: effectiveTabs(node.attrs) };
}

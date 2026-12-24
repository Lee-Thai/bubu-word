import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { isInTable } from "@tiptap/pm/tables";
import type { PageSetup } from "../../ipc/types";
import { twipsToPx } from "../../shared/document/units";
import type { Area } from "./positions";

/** Room of the table cell with the cursor, from the left edge of its page. */
function cellArea(editor: Editor, page: PageSetup, widest: number): Area | null {
  const { state, view } = editor;
  if (!isInTable(state)) return null;
  const { $from } = state.selection;
  // The selection of a whole cell starts before its first paragraph.
  const dom = view.nodeDOM($from.parent.isTextblock ? $from.before() : $from.pos);
  const paper = view.dom.closest(".page")?.getBoundingClientRect();
  if (!(dom instanceof HTMLElement) || !paper || paper.width === 0) return null;
  const scale = widest / paper.width;
  const edge = paper.left + (widest - page.width) / 2 / scale;
  const box = dom.getBoundingClientRect();
  const { marginLeft, marginRight } = getComputedStyle(dom);
  const margin = (value: string) => (parseFloat(value) || 0) / twipsToPx(1);
  return {
    left: Math.round((box.left - edge) * scale - margin(marginLeft)),
    right: Math.round((box.right - edge) * scale + margin(marginRight)),
  };
}

/** The part of the paper indents and tabs are counted in: the margins, or a table cell.
 * All pages stand in the middle of the widest one. */
export function useTextArea(editor: Editor | null, page: PageSetup | null, widest: number): Area | null {
  const [cell, setCell] = useState<Area | null>(null);

  useEffect(() => {
    if (!editor || !page) return setCell(null);
    let timer = 0;
    const measure = () => {
      const next = editor.isDestroyed ? null : cellArea(editor, page, widest);
      setCell((now) => (now?.left === next?.left && now?.right === next?.right ? now : next));
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure);
    };
    measure();
    editor.on("transaction", later);
    return () => {
      window.clearTimeout(timer);
      editor.off("transaction", later);
    };
  }, [editor, page, widest]);

  if (!page) return null;
  return cell ?? { left: page.marginLeft + page.gutter, right: page.width - page.marginRight };
}

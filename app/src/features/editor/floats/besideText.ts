import { Mark, type Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import type { RunProps } from "../../../ipc/types";
import { marksFor } from "../runProps";

const isPicture = (node: Node | null) => node?.type.name === "image" || node?.type.name === "drawing";

/**
 * Pictures and drawings have no formatting of their own. Text that is typed next to one
 * gets that of the text around it, as in Word.
 */
export const besideText = () =>
  new Plugin({
    appendTransaction: (_, __, state) => {
      const { empty, $from } = state.selection;
      if (!empty || state.storedMarks || !isPicture($from.nodeBefore ?? $from.nodeAfter)) return null;
      const { parent } = $from;
      const index = $from.index();
      const nodes = parent.content.content;
      const text = nodes.slice(0, index).reverse().find((n) => n.isText) ?? nodes.slice(index).find((n) => n.isText);
      const marks = text
        ? text.marks.filter((mark) => mark.type.spec.inclusive !== false)
        : marksFor((parent.attrs.mark ?? {}) as RunProps).map((json) => Mark.fromJSON(state.schema, json));
      return marks.length > 0 ? state.tr.setStoredMarks(marks) : null;
    },
  });

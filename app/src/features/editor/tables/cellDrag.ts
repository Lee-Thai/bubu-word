import { Plugin } from "@tiptap/pm/state";

/**
 * Selecting text in a cell that is on two pages. Between them the mouse is over the paper,
 * which `tableEditing` takes for leaving the cell, and then selects all of it.
 */
export function cellDragPlugin() {
  let stop: (() => void) | undefined;
  return new Plugin({
    props: {
      handleDOMEvents: {
        mousedown(_, event) {
          const target = event.target as Element;
          const cell = target.closest?.("td.cell-cut");
          stop?.();
          if (!cell) return false;
          const move = (e: MouseEvent) => {
            if (e.target instanceof Element && e.target.closest("td")) return;
            const { left, right, top, bottom } = cell.getBoundingClientRect();
            const inside =
              e.clientX >= left && e.clientX <= right && e.clientY >= top && e.clientY <= bottom;
            // The browser goes on selecting by itself.
            if (inside) e.stopPropagation();
          };
          const end = () => {
            window.removeEventListener("mousemove", move, true);
            window.removeEventListener("mouseup", end, true);
            stop = undefined;
          };
          stop = end;
          window.addEventListener("mousemove", move, true);
          window.addEventListener("mouseup", end, true);
          return false;
        },
      },
    },
    view: () => ({ destroy: () => stop?.() }),
  });
}

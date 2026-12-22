import type { EditorView } from "@tiptap/pm/view";
import { trackDrag } from "../dragging";
import { paperOf } from "./paper";

/** Smaller moves of the mouse are part of a click. */
const LEAST = 3;
/** The window scrolls while the mouse is this close to its edge. */
const EDGE = 40;
const SPEED = 12;

/** Lets a copy of a picture follow the mouse, and gives the place where it was let go. */
export function dragFloat(
  view: EditorView,
  box: HTMLElement,
  start: MouseEvent,
  onDrop: (dx: number, dy: number) => void,
) {
  const from = paperOf(view)?.point(start.clientX, start.clientY);
  const canvas = view.dom.closest(".app-canvas");
  if (!from) return;
  let ghost: HTMLElement | null = null;
  let last = start;
  let timer = 0;
  const rect = box.getBoundingClientRect();

  const scroll = () => {
    const area = canvas!.getBoundingClientRect();
    if (last.clientY < area.top + EDGE) canvas!.scrollTop -= SPEED;
    else if (last.clientY > area.bottom - EDGE) canvas!.scrollTop += SPEED;
  };
  const show = () => {
    ghost = box.cloneNode(true) as HTMLElement;
    ghost.classList.remove("selected", "floating");
    ghost.classList.add("image-ghost");
    const scale = rect.width / (parseFloat(box.style.width) || rect.width);
    ghost.style.transform = `scale(${scale})`;
    ghost.style.clipPath = "";
    ghost.style.zIndex = "";
    document.body.append(ghost);
    if (canvas) timer = window.setInterval(scroll, 16);
  };
  trackDrag({
    onMove: (event) => {
      last = event;
      const [dx, dy] = [event.clientX - start.clientX, event.clientY - start.clientY];
      if (!ghost && Math.hypot(dx, dy) < LEAST) return;
      if (!ghost) show();
      ghost!.style.left = `${rect.left + dx}px`;
      ghost!.style.top = `${rect.top + dy}px`;
    },
    onEnd: () => {
      window.clearInterval(timer);
      ghost?.remove();
    },
    onDrop: (event) => {
      if (!ghost) return;
      // The page may have been scrolled meanwhile.
      const to = paperOf(view)?.point(event.clientX, event.clientY);
      if (to) onDrop(to.x - from.x, to.y - from.y);
    },
  });
}

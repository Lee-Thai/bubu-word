interface Drag {
  onMove: (event: MouseEvent) => void;
  onDrop: (event: MouseEvent) => void;
  /** Runs at the end in any case, before `onDrop`. */
  onEnd: () => void;
}

/** Follows the mouse until the button is released. Escape cancels. */
export function trackDrag({ onMove, onDrop, onEnd }: Drag) {
  const stop = () => {
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", finish);
    window.removeEventListener("keydown", cancel, true);
    onEnd();
  };
  const finish = (event: MouseEvent) => {
    stop();
    onDrop(event);
  };
  const cancel = (event: KeyboardEvent) => {
    // Typing while dragging would move what is dragged away from its position.
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") stop();
  };
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", finish);
  window.addEventListener("keydown", cancel, true);
}

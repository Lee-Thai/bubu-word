import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { vi } from "../../../shared/i18n/vi";
import { showMessage } from "../../../shared/state/errorDialog";
import { focusInPlace } from "../focusInPlace";
import { addPictures, isPicture } from "./paste";

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** Place in the text nearest to the mouse, or null when it is not over the paper. */
function dropPosition(view: EditorView, event: DragEvent): number | null {
  const paper = view.dom.closest(".page") ?? view.dom;
  if (!paper.contains(event.target as Node)) return null;
  const box = view.dom.getBoundingClientRect();
  // Just inside, so that the margins count as the line next to them.
  const inside = (value: number, from: number, to: number) =>
    Math.max(from + 1, Math.min(to - 1, value));
  const found = view.posAtCoords({
    left: inside(event.clientX, box.left, box.right),
    top: inside(event.clientY, box.top, box.bottom),
  });
  const $pos = view.state.doc.resolve(found?.pos ?? view.state.doc.content.size);
  return TextSelection.near($pos, -1).from;
}

/**
 * Picture files dragged into the page from outside. The window takes every file, because
 * the webview would otherwise open it in place of the app.
 */
export const fileDropPlugin = () =>
  new Plugin({
    view(view) {
      const caret = document.createElement("div");
      caret.className = "drop-caret";

      // The text and its headers all listen, but only one of them can be edited.
      const over = (event: DragEvent) => {
        if (!hasFiles(event) || !view.editable) return;
        event.preventDefault();
        event.stopPropagation();
        const pos = dropPosition(view, event);
        event.dataTransfer!.dropEffect = pos === null ? "none" : "copy";
        if (pos === null) return caret.remove();
        const { left, top, bottom } = view.coordsAtPos(pos);
        Object.assign(caret.style, { left: `${left}px`, top: `${top}px`, height: `${bottom - top}px` });
        document.body.append(caret);
      };
      const leave = (event: DragEvent) => {
        // Moving on to another element is no leaving.
        if (!event.relatedTarget) caret.remove();
      };
      const drop = (event: DragEvent) => {
        caret.remove();
        if (!hasFiles(event) || !view.editable) return;
        event.preventDefault();
        event.stopPropagation();
        const pos = dropPosition(view, event);
        if (pos === null) return;
        const files = [...event.dataTransfer!.files].filter(isPicture);
        if (files.length === 0) return showMessage(vi.image.insertFailed, vi.image.onlyPictures);
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
        focusInPlace(view);
        void addPictures(view, files, vi.image.insertFailed);
      };

      const on = { dragenter: over, dragover: over, dragleave: leave, drop } as const;
      const names = Object.keys(on) as (keyof typeof on)[];
      names.forEach((name) => window.addEventListener(name, on[name], true));
      return {
        destroy() {
          caret.remove();
          names.forEach((name) => window.removeEventListener(name, on[name], true));
        },
      };
    },
  });

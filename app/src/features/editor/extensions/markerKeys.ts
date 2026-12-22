import { type Editor, Extension } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

/**
 * Bookmarks have no width. Deleting next to one would remove the bookmark and seem to do
 * nothing, so the cursor steps over it first and the key does its normal work from there.
 */
function skipMarkers(editor: Editor, direction: 1 | -1): false {
  const { state, view } = editor;
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return false;
  let $pos = $from;
  for (;;) {
    const next = direction < 0 ? $pos.nodeBefore : $pos.nodeAfter;
    if (next?.type.name !== "opaqueInline" || next.attrs.kind !== "marker") break;
    $pos = state.doc.resolve($pos.pos + direction * next.nodeSize);
  }
  if ($pos !== $from) view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, $pos.pos)));
  return false;
}

export const MarkerKeys = Extension.create({
  name: "markerKeys",
  // Before all others, which look at where the cursor is.
  priority: 2000,

  addKeyboardShortcuts() {
    const back = () => skipMarkers(this.editor, -1);
    const forward = () => skipMarkers(this.editor, 1);
    return {
      Backspace: back,
      "Mod-Backspace": back,
      "Alt-Backspace": back,
      Delete: forward,
      "Mod-Delete": forward,
      "Alt-Delete": forward,
    };
  },
});

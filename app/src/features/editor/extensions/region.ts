import { Extension } from "@tiptap/core";
import { redo, redoDepth, undo, undoDepth } from "@tiptap/pm/history";
import { useEditorBridge } from "../../../shared/state/editorBridge";
import { leaveRegion } from "../../../shared/state/region";

/** What is different while a header or footer is edited. */
export const RegionKeys = Extension.create({
  name: "regionKeys",
  // After all others, which makes these commands the ones that count.
  priority: 10,

  addCommands() {
    // With nothing left to undo here, go on with the document, as if there was one history.
    const inDocument = (name: "undo" | "redo") => {
      // After this command, because the change can replace this editor.
      queueMicrotask(() => useEditorBridge.getState().body?.commands[name]());
      return true;
    };
    return {
      undo:
        () =>
        ({ state, dispatch }) =>
          undoDepth(state) > 0 ? undo(state, dispatch) : !dispatch || inDocument("undo"),
      redo:
        () =>
        ({ state, dispatch }) =>
          redoDepth(state) > 0 ? redo(state, dispatch) : !dispatch || inDocument("redo"),
    };
  },

  addKeyboardShortcuts: () => ({
    Escape: () => {
      leaveRegion();
      return true;
    },
  }),
});

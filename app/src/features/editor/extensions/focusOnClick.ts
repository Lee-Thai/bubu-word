import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { focusInPlace } from "../focusInPlace";

/** A click gives the focus back to the page, without moving it away from the mouse. */
export const FocusOnClick = Extension.create({
  name: "focusOnClick",
  // Before other plugins handle the mouse.
  priority: 1300,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            mousedown(view) {
              if (!view.hasFocus()) focusInPlace(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});

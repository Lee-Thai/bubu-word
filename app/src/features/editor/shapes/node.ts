import { Node } from "@tiptap/core";
import { attribute, ownOnly, type Scoped, tokenOf } from "../extensions/opaque";
import { ShapeView } from "./view";
import "./shapes.css";

/** Lines, boxes and groups of them. They are shown, and saved as they were. */
export const DrawingNode = Node.create<Scoped>({
  name: "drawing",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions: () => ({ scope: "" }),

  addAttributes: () => ({ xml: attribute("xml", ""), drawing: attribute("drawing", null) }),

  parseHTML() {
    return [{ tag: "span[data-drawing]", priority: 100, getAttrs: ownOnly(this.options) }];
  },

  /** Only for the clipboard. The page uses `ShapeView`. */
  renderHTML({ HTMLAttributes }) {
    return ["span", { ...HTMLAttributes, "data-token": tokenOf(this.options) }];
  },

  addNodeView() {
    return ({ node, view, getPos }) => new ShapeView(node, view, getPos as () => number | undefined);
  },
});

import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import type { EditorView, NodeView } from "@tiptap/pm/view";
import type { DocxDrawing, DocxShape } from "../../../ipc/types";
import { EMU_PER_PX } from "../../../shared/document/images";
import { vi } from "../../../shared/i18n/vi";
import { type FloatView, holds, registerFloat } from "../floats/box";
import { focusInPlace } from "../focusInPlace";
import { paint, roundness } from "./paint";
import { textOf } from "./text";

const px = (emu: number) => `${+(emu / EMU_PER_PX).toFixed(3)}px`;

/** How close to a line a click has to be, in pixels of the window. */
const NEAR = 5;
const FULL_TURN = 60_000;

/** Lines and boxes that were drawn in Word. They can be selected and deleted. */
export class ShapeView implements NodeView, FloatView {
  dom: HTMLElement;
  readonly box = document.createElement("span");
  at: { x: number; y: number } | null = null;
  private readonly drawing: DocxDrawing;

  constructor(
    private node: Node,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.drawing = node.attrs.drawing;
    const { width, height, float, shapes } = this.drawing;
    this.box.className = "doc-shape";
    this.box.title = vi.editor.readOnly;
    this.box.style.width = px(width);
    this.box.style.height = px(height);
    this.box.append(...shapes.map((shape) => this.draw(shape)));
    this.dom = this.box;
    if (float) {
      this.box.classList.add("floating");
      // Nobody knows its place yet.
      this.box.style.visibility = "hidden";
      this.dom = document.createElement("span");
      this.dom.className = "float-anchor";
      this.dom.append(this.box);
      this.box.addEventListener("mousedown", (event) => this.grab(event));
      registerFloat(this);
    }
  }

  private draw(shape: DocxShape): HTMLElement {
    const { x, y, width, height, rotation, text } = shape;
    const el = document.createElement("span");
    el.className = "shape";
    Object.assign(el.style, {
      left: px(Math.min(x, x + width)),
      top: px(Math.min(y, y + height)),
      width: px(Math.abs(width)),
      height: px(Math.abs(height)),
      rotate: rotation ? `${rotation / FULL_TURN}deg` : "",
    });
    el.append(paint(shape));
    if (text) {
      const area = document.createElement("div");
      area.className = `shape-text ${text.anchor}`;
      const [across, down] = roundness(shape);
      const room = text.insets.map((inset, i) => px(inset + (i % 2 ? down : across) * EMU_PER_PX));
      const [left, top, right, bottom] = room;
      area.style.padding = [top, right, bottom, left].join(" ");
      area.append(textOf(text, this.view.state.schema));
      el.append(area);
    }
    return el;
  }

  grab(event: MouseEvent) {
    const pos = this.getPos();
    if (event.button !== 0 || !this.view.editable || pos === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.view.hasFocus()) focusInPlace(this.view);
    const { state } = this.view;
    this.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)));
  }

  /** A frame around a whole page must not catch the clicks inside of it. */
  isAt(x: number, y: number) {
    return [...this.box.children].some((el, i) => {
      const rect = el.getBoundingClientRect();
      if (!holds(rect, x, y, NEAR)) return false;
      const { kind, text } = this.drawing.shapes[i];
      const inside = new DOMRect(
        rect.left + NEAR, rect.top + NEAR, rect.width - 2 * NEAR, rect.height - 2 * NEAR,
      );
      return kind === "line" || !!text || !holds(inside, x, y);
    });
  }

  update(node: Node) {
    if (node.type !== this.node.type || node.attrs.drawing !== this.drawing) return false;
    this.node = node;
    return true;
  }

  selectNode() {
    this.box.classList.add("selected");
  }

  deselectNode() {
    this.box.classList.remove("selected");
  }

  stopEvent(event: Event) {
    return this.dom !== this.box && event.type.startsWith("mouse");
  }

  ignoreMutation() {
    return true;
  }
}

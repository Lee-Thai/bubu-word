import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import type { Decoration, EditorView, NodeView } from "@tiptap/pm/view";
import type { Area } from "../../../ipc/layout";
import { EMU_PER_PX, type ImageAttrs } from "../../../shared/document/images";
import { vi } from "../../../shared/i18n/vi";
import { useUi } from "../../../shared/state/ui";
import { trackDrag } from "../dragging";
import { dragFloat } from "../floats/drag";
import { cornerShift, moveFloat, shifted } from "../floats/move";
import { focusInPlace } from "../focusInPlace";
import { cropped, type Handle, HANDLES, NO_CROP, resized, uncropped, WHOLE } from "./geometry";
import { loadImage } from "./media";

const px = (emu: number) => `${emu / EMU_PER_PX}px`;
const percent = (part: number) => `${(part * 100) / WHOLE}%`;

type Shape = Pick<ImageAttrs, "width" | "height" | "crop">;

/** Handles are drawn a little outside of the picture. */
const HANDLE_ROOM = 8;

function element(className: string, ...children: HTMLElement[]) {
  const el = document.createElement("span");
  el.className = className;
  el.append(...children);
  return el;
}

const views = new WeakMap<object, ImageView>();

export const imageViewOf = (dom: unknown) =>
  typeof dom === "object" && dom ? views.get(dom) : undefined;

/** A picture in the page, with handles while it is selected. */
export class ImageView implements NodeView {
  /** The picture itself, or for a free one only its place in the text. */
  dom: HTMLElement;
  readonly box: HTMLElement;
  /** Where a free picture is on the pages. */
  at: { x: number; y: number } | null = null;
  private pictures = [0, 1, 2].map(() => {
    const img = document.createElement("img");
    img.draggable = false;
    img.alt = "";
    return img;
  });
  private visible: HTMLElement;
  /** The whole picture, shown while cropping. */
  private whole: HTMLElement;
  private frame: HTMLElement;

  constructor(
    private node: Node,
    private view: EditorView,
    private getPos: () => number | undefined,
    decorations: readonly Decoration[],
  ) {
    const handles = () => HANDLES.map((h) => this.handle(h));
    const [shown, faded, kept] = this.pictures;
    this.visible = element("image-visible", shown);
    faded.className = "image-faded";
    this.frame = element("image-frame", ...handles());
    this.whole = element("image-whole", faded, kept, this.frame);
    this.box = element("doc-image", this.visible, this.whole, element("image-handles", ...handles()));
    this.dom = this.box;
    if (node.attrs.float) {
      this.box.classList.add("floating");
      // Nobody knows its place yet.
      this.box.style.visibility = "hidden";
      this.dom = element("float-anchor", this.box);
      this.box.addEventListener("mousedown", (event) => this.grab(event));
      this.box.addEventListener("dblclick", (event) => {
        if (!this.view.editable) return;
        event.stopPropagation();
        useUi.getState().setTab("image");
      });
    }
    views.set(this.dom, this);
    this.load();
    this.update(node, decorations);
  }

  private load() {
    loadImage(this.node.attrs.id).then(
      (url) => this.pictures.forEach((img) => (img.src = url)),
      () => {
        this.box.classList.add("image-missing");
        this.box.title = vi.image.missing;
      },
    );
  }

  private handle(name: Handle) {
    const el = element(`image-handle ${name}`);
    el.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      this.drag(name, event);
    });
    return el;
  }

  /** Puts a free picture on its page, from the place it has in the text. */
  place(to: Area, anchor: Area, page: Area, level: number) {
    this.at = { x: to.left, y: to.top };
    const { style } = this.box;
    style.left = `${to.left - anchor.left}px`;
    style.top = `${to.top - anchor.top}px`;
    style.zIndex = `${level}`;
    // The paper ends there, but the handles are always complete.
    const sides = [page.top - to.top, to.right - page.right, to.bottom - page.bottom, page.left - to.left];
    const cut = sides.map((side) => (side > 0 ? `${side}px` : `${-HANDLE_ROOM}px`));
    style.clipPath = sides.some((side) => side > 0) ? `inset(${cut.join(" ")})` : "";
    style.visibility = "";
  }

  /** Selects a free picture, and moves it along with the mouse. */
  grab(event: MouseEvent) {
    const pos = this.getPos();
    if (event.button !== 0 || !this.view.editable || pos === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.view.hasFocus()) focusInPlace(this.view);
    const { state } = this.view;
    this.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)));
    if (this.box.classList.contains("cropping")) return;
    dragFloat(this.view, this.box, event, (dx, dy) => {
      const now = this.getPos();
      if (now === undefined || !this.at) return;
      moveFloat(this.view, now, this.at.x + dx, this.at.y + dy, true);
    });
  }

  private drag(handle: Handle, start: MouseEvent) {
    const attrs = this.node.attrs as ImageAttrs;
    const cropping = this.box.classList.contains("cropping");
    // EMU per screen pixel, with the zoom of the page included.
    const scale = attrs.width / this.box.getBoundingClientRect().width;
    const result = (event: MouseEvent): Shape => {
      const by = [(event.clientX - start.clientX) * scale, (event.clientY - start.clientY) * scale];
      return cropping
        ? cropped(attrs, attrs.crop ?? NO_CROP, handle, by[0], by[1])
        : { ...resized(attrs, handle, by[0], by[1]), crop: attrs.crop };
    };
    trackDrag({
      // The page stands still while cropping. Only the frame moves.
      onMove: (event) => {
        const shape = result(event);
        if (cropping) return this.showCrop(shape);
        this.show(shape);
        const shift = attrs.float ? cornerShift(attrs, shape, handle) : { x: 0, y: 0 };
        this.box.style.translate = `${px(shift.x)} ${px(shift.y)}`;
      },
      onEnd: () => {
        this.box.style.translate = "";
        this.show(attrs);
      },
      onDrop: (event) => {
        const pos = this.getPos();
        if (this.view.isDestroyed || pos === undefined) return;
        if (event.clientX === start.clientX && event.clientY === start.clientY) return;
        const { tr } = this.view.state;
        const shape = result(event);
        const float = attrs.float && shifted(attrs.float, cornerShift(attrs, shape, handle));
        tr.setNodeMarkup(pos, undefined, { ...attrs, ...shape, float });
        this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
      },
    });
  }

  private show(shape: Shape) {
    const crop = shape.crop ?? NO_CROP;
    const whole = uncropped(shape, crop);
    this.box.style.width = px(shape.width);
    this.box.style.height = px(shape.height);
    for (const el of [this.pictures[0], this.whole]) {
      el.style.width = px(whole.width);
      el.style.height = px(whole.height);
      el.style.left = px((-crop.left * whole.width) / WHOLE);
      el.style.top = px((-crop.top * whole.height) / WHOLE);
    }
    this.showCrop(shape);
  }

  private showCrop({ crop }: Shape) {
    const { top, right, bottom, left } = crop ?? NO_CROP;
    const sides = [top, right, bottom, left].map(percent);
    this.frame.style.inset = sides.join(" ");
    this.pictures[2].style.clipPath = `inset(${sides.join(" ")})`;
  }

  update(node: Node, decorations: readonly Decoration[]) {
    if (node.type !== this.node.type || !node.attrs.float !== !this.node.attrs.float) return false;
    const changed = node.attrs.id !== this.node.attrs.id;
    this.node = node;
    if (changed) this.load();
    this.box.classList.toggle("cropping", decorations.some((d) => d.spec.cropping));
    this.show(node.attrs as ImageAttrs);
    return true;
  }

  selectNode() {
    this.box.classList.add("selected");
  }

  deselectNode() {
    this.box.classList.remove("selected");
  }

  stopEvent(event: Event) {
    if (this.dom !== this.box && event.type.startsWith("mouse")) return true;
    return (event.target as Element).classList?.contains("image-handle") ?? false;
  }

  ignoreMutation() {
    return true;
  }
}

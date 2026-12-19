import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import type { Decoration, EditorView, NodeView } from "@tiptap/pm/view";
import { EMU_PER_PX, type ImageAttrs } from "../../../shared/document/images";
import { vi } from "../../../shared/i18n/vi";
import { trackDrag } from "../dragging";
import { cropped, type Handle, HANDLES, NO_CROP, resized, uncropped, WHOLE } from "./geometry";
import { loadImage } from "./media";

const px = (emu: number) => `${emu / EMU_PER_PX}px`;
const percent = (part: number) => `${(part * 100) / WHOLE}%`;

type Shape = Pick<ImageAttrs, "width" | "height" | "crop">;

function element(className: string, ...children: HTMLElement[]) {
  const el = document.createElement("span");
  el.className = className;
  el.append(...children);
  return el;
}

/** A picture in the page, with handles while it is selected. */
export class ImageView implements NodeView {
  dom: HTMLElement;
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
    this.dom = element("doc-image", this.visible, this.whole, element("image-handles", ...handles()));
    this.load();
    this.update(node, decorations);
  }

  private load() {
    loadImage(this.node.attrs.id).then(
      (url) => this.pictures.forEach((img) => (img.src = url)),
      () => {
        this.dom.classList.add("image-missing");
        this.dom.title = vi.image.missing;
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

  private drag(handle: Handle, start: MouseEvent) {
    const attrs = this.node.attrs as ImageAttrs;
    const cropping = this.dom.classList.contains("cropping");
    // EMU per screen pixel, with the zoom of the page included.
    const scale = attrs.width / this.dom.getBoundingClientRect().width;
    const result = (event: MouseEvent): Shape => {
      const by = [(event.clientX - start.clientX) * scale, (event.clientY - start.clientY) * scale];
      return cropping
        ? cropped(attrs, attrs.crop ?? NO_CROP, handle, by[0], by[1])
        : { ...resized(attrs, handle, by[0], by[1]), crop: attrs.crop };
    };
    trackDrag({
      // The page stands still while cropping. Only the frame moves.
      onMove: (event) => (cropping ? this.showCrop(result(event)) : this.show(result(event))),
      onEnd: () => this.show(attrs),
      onDrop: (event) => {
        const pos = this.getPos();
        if (this.view.isDestroyed || pos === undefined) return;
        if (event.clientX === start.clientX && event.clientY === start.clientY) return;
        const { tr } = this.view.state;
        tr.setNodeMarkup(pos, undefined, { ...attrs, ...result(event) });
        this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
      },
    });
  }

  private show(shape: Shape) {
    const crop = shape.crop ?? NO_CROP;
    const whole = uncropped(shape, crop);
    this.dom.style.width = px(shape.width);
    this.dom.style.height = px(shape.height);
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
    if (node.type !== this.node.type) return false;
    const changed = node.attrs.id !== this.node.attrs.id;
    this.node = node;
    if (changed) this.load();
    this.dom.classList.toggle("cropping", decorations.some((d) => d.spec.cropping));
    this.show(node.attrs as ImageAttrs);
    return true;
  }

  selectNode() {
    this.dom.classList.add("selected");
  }

  deselectNode() {
    this.dom.classList.remove("selected");
  }

  stopEvent(event: Event) {
    return (event.target as Element).classList?.contains("image-handle") ?? false;
  }

  ignoreMutation() {
    return true;
  }
}

import type { EditorView } from "@tiptap/pm/view";
import type { Area } from "../../../ipc/layout";
import { pageAt, type PageBox } from "../../../shared/document/pageBoxes";
import { pageScale } from "../tabs/layout";

export interface PaperInfo {
  /** The pages that the text of the editor is on. */
  boxes: PageBox[];
  /** Where the text starts on each of them. */
  starts: number[];
}

const papers = new WeakMap<EditorView, () => PaperInfo | null>();

/** Tells which pages an editor writes on. */
export function setPaper(view: EditorView, info: () => PaperInfo | null) {
  papers.set(view, info);
}

/** The pages below an editor, in CSS pixels from the top left corner of all pages. */
export class Paper {
  constructor(
    private readonly info: PaperInfo,
    private readonly left: number,
    private readonly top: number,
    /** Pixels on the screen for one on the page. */
    readonly scale: number,
  ) {}

  /** A place on the screen. */
  point(x: number, y: number) {
    return { x: (x - this.left) / this.scale, y: (y - this.top) / this.scale };
  }

  area(rect: Area): Area {
    const { x: left, y: top } = this.point(rect.left, rect.top);
    const { x: right, y: bottom } = this.point(rect.right, rect.bottom);
    return { left, top, right, bottom };
  }

  pageAt(y: number): number {
    return pageAt(this.info.boxes, y);
  }

  page(index: number): Area {
    const { left, top, right, bottom } = this.info.boxes[index];
    return { left, top, right, bottom };
  }

  /** The room between the margins. */
  text(index: number): Area {
    const { textLeft: left, textTop: top, textRight: right, textBottom: bottom } = this.info.boxes[index];
    return { left, top, right, bottom };
  }

  start(index: number): number {
    return this.info.starts[index];
  }

  isOdd(index: number): boolean {
    return this.info.boxes[index].number % 2 !== 0;
  }
}

/** Null while nothing is laid out. */
export function paperOf(view: EditorView): Paper | null {
  const info = view.isDestroyed ? null : papers.get(view)?.();
  const scale = info ? pageScale(view.dom) : 0;
  if (!info || scale === 0) return null;
  const { left, top } = view.dom.closest(".page")!.getBoundingClientRect();
  return new Paper(info, left, top, scale);
}

import type { EditorView } from "@tiptap/pm/view";
import type { Area } from "../../../ipc/layout";
import type { PageSetup } from "../../../ipc/types";
import { pageNumber } from "../../../shared/document/page";
import { pageAt, type PageBox } from "../../../shared/document/pageBoxes";
import { twipsToPx } from "../../../shared/document/units";
import { pageScale } from "../tabs/layout";

export interface PaperInfo {
  setup: PageSetup;
  /** The pages that the text of the editor is on. */
  boxes: PageBox[];
  /** Where the text starts on each of them. */
  starts: number[];
  /** Index of the first one in the document. */
  first: number;
}

const papers = new WeakMap<EditorView, () => PaperInfo | null>();

/** Tells which pages an editor writes on. */
export function setPaper(view: EditorView, info: () => PaperInfo | null) {
  papers.set(view, info);
}

/** The pages below an editor, in CSS pixels from the top left corner of the first page. */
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
    const { top, bottom } = this.info.boxes[index];
    return { left: 0, top, right: twipsToPx(this.info.setup.width), bottom };
  }

  /** The room between the margins. */
  text(index: number): Area {
    const { textTop: top, textBottom: bottom } = this.info.boxes[index];
    const { width, marginLeft, gutter, marginRight } = this.info.setup;
    return { left: twipsToPx(marginLeft + gutter), top, right: twipsToPx(width - marginRight), bottom };
  }

  start(index: number): number {
    return this.info.starts[index];
  }

  isOdd(index: number): boolean {
    return pageNumber(this.info.first + index, this.info.setup) % 2 !== 0;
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

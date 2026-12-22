import type { EditorView } from "@tiptap/pm/view";
import { paginate, type FlowPage } from "../../../ipc/layout";
import type { PageSetup } from "../../../ipc/types";
import { pageAt, pageBoxes, type PageBox } from "../../../shared/document/pageBoxes";
import { usePageRoom } from "../../../shared/state/pageRoom";
import { arrangeFloats, type PlacedFloat } from "../floats/arrange";
import { setPaper } from "../floats/paper";
import { pageScale } from "../tabs/layout";
import { breaksOf } from "./breaks";
import { measureFlow, type Hole, type MeasuredFlow } from "./flow";
import { drawHoles } from "./holes";
import { showBreaks } from "./plugin";
import { drawRepeats } from "./repeats";
import { CursorScroll } from "./scroll";

/** What the screen shows at the moment. */
export interface Layout extends MeasuredFlow {
  pages: FlowPage[];
  boxes: PageBox[];
  /** Pictures in front of and behind the text, the lowest one first. */
  floats: PlacedFloat[];
}

/** A change can move lines that move others. More rounds than this do not help. */
const MAX_ROUNDS = 5;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const layouts = new WeakMap<EditorView, PageLayout>();

/** Tells which page something ends on. Null while the pages of an editor are not known. */
export function pagesIn(view: EditorView): ((pos: number) => number) | null {
  const layout = layouts.get(view);
  return layout?.current ? (pos) => layout.pageOf(pos) : null;
}

/** Divides the text of one editor into pages, and does it again after every change. */
export class PageLayout {
  current: Layout | null = null;
  private page: PageSetup | null = null;
  private extra = 0;
  private holes: Hole[] = [];
  private timer = 0;
  private running: Promise<void> | null = null;
  /** Something changed while it was running. */
  private again = false;
  /** Time the last layout took, so that long documents leave room for typing. */
  private cost = 0;
  private readonly scroll: CursorScroll;

  constructor(
    private readonly view: EditorView,
    /** Where the elements go that text flows around. */
    private readonly host: HTMLElement,
    /** Where rows go that repeat on every page. */
    private readonly repeats: HTMLElement,
    /** Called when something starts on another page than before. */
    private readonly onMoved: () => void,
  ) {
    layouts.set(view, this);
    this.scroll = new CursorScroll(view);
    setPaper(view, () => {
      const { current, page } = this;
      if (!current || !page) return null;
      const starts = current.boxes.map((box, i) => box.textTop + current.pages[i].header);
      return { setup: page, boxes: current.boxes, starts, first: 0 };
    });
  }

  /** `page` has its effective margins, and `extra` twips less room on the first page. */
  setPage(page: PageSetup, extra: number) {
    [this.page, this.extra] = [page, extra];
    this.request();
  }

  request = () => {
    if (this.running) this.again = true;
    if (this.timer || this.running) return;
    this.timer = window.setTimeout(() => void this.settle(), Math.min(500, 3 * this.cost));
  };

  destroy() {
    clearTimeout(this.timer);
    this.page = null;
    layouts.delete(this.view);
    this.scroll.destroy();
  }

  /** Resolves when pages fit the text as it is now. */
  async settle(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = 0;
    await this.running;
    this.again = false;
    this.running = this.run().then(() => this.arrange()).finally(() => {
      this.running = null;
      if (this.again) this.request();
      else this.scroll.release();
    });
    return this.running;
  }

  pageOf(pos: number): number {
    const { view, current } = this;
    const dom = view.nodeDOM(pos);
    const place = this.place();
    if (!current || !place || !(dom instanceof HTMLElement)) return 0;
    const below = parseFloat(getComputedStyle(dom).paddingBottom) || 0;
    const y = (dom.getBoundingClientRect().bottom - place.top) / place.scale - below;
    return pageAt(current.boxes, y - 1);
  }

  /** Index of the page at a height on the screen. */
  pageAtHeight(y: number): number {
    const place = this.place();
    return this.current && place ? pageAt(this.current.boxes, (y - place.top) / place.scale) : 0;
  }

  /** Where the first page starts on the screen. Null while nothing is laid out. */
  private place() {
    const { view } = this;
    if (view.isDestroyed) return null;
    const scale = pageScale(view.dom);
    const paper = view.dom.closest(".page");
    return scale > 0 && paper ? { scale, top: paper.getBoundingClientRect().top } : null;
  }

  /** Free pictures come last, because they stand next to text that is in its place. */
  private async arrange() {
    const floats = await arrangeFloats(this.view);
    if (!floats || !this.current) return;
    this.current.floats = floats;
    const areas = floats.map(({ page, left, top, right, bottom }) => {
      const paper = this.current!.boxes[page];
      return { left, right, top: Math.max(top, paper.top), bottom: Math.min(bottom, paper.bottom) };
    });
    const room = usePageRoom.getState();
    if (!same(room.floats, areas)) room.set({ floats: areas });
  }

  private async run() {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const [place, page] = [this.place(), this.page];
      if (!place || !page) return;
      const started = performance.now();
      const { doc } = this.view.state;
      const flow = measureFlow(this.view, place.scale, place.top, this.holes);
      const [first] = pageBoxes(page, this.extra, 1);
      const [, other] = pageBoxes(page, this.extra, 2);
      let pages: FlowPage[];
      const measured = performance.now() - started;
      try {
        pages = await paginate({
          firstHeight: first.textBottom - first.textTop,
          height: other.textBottom - other.textTop,
          blocks: flow.blocks,
        });
      } catch {
        // Outside of the app there is nobody to ask. The text stays on one long page.
        return;
      }
      if (this.view.isDestroyed) return;
      // Something changed meanwhile, so this is about an older text.
      if (this.view.state.doc !== doc || this.page !== page) continue;
      const boxes = pageBoxes(page, this.extra, pages.length);
      const drawing = performance.now();
      this.scroll.fits(doc);
      const changed = this.show({ ...flow, pages, boxes, floats: this.current?.floats ?? [] });
      this.cost = measured + performance.now() - drawing;
      if (!changed) return;
    }
  }

  private show(layout: Layout): boolean {
    const before = this.current;
    const breaks = breaksOf(layout, layout.pages, layout.boxes);
    this.current = layout;
    const { holes } = breaks;
    const redrawn = !same([holes, layout.boxes[0]], [this.holes, before?.boxes[0]]);
    if (!same(holes, this.holes)) {
      drawHoles(this.host, holes);
      this.holes = holes;
    }
    const moved = showBreaks(this.view, breaks);
    drawRepeats(this.repeats, layout);
    const starts = (l: Layout | null) => l?.pages.map((p) => p.start);
    const old = usePageRoom.getState().pages;
    if (!same(old, layout.pages)) usePageRoom.getState().set({ pages: layout.pages });
    if (!same(starts(before), starts(layout))) this.onMoved();
    return redrawn || moved;
  }
}

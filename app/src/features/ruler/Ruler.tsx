import { useEffect, useRef, useState } from "react";
import type { TabAlign } from "../../ipc/types";
import { widestPaper } from "../../shared/document/pageBoxes";
import { twipsToPx } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { useUi } from "../../shared/state/ui";
import { Handles, TabShape } from "./Handles";
import { ticks } from "./ticks";
import { useTextArea } from "./useTextArea";
import "./ruler.css";

const NEW_TABS = ["left", "center", "right", "decimal"] as const satisfies TabAlign[];

/**
 * Horizontal ruler in centimeters. Zero is the left margin, or the start of the table cell
 * with the cursor, as in Word.
 */
export function Ruler({ canvas }: { canvas: React.RefObject<HTMLElement | null> }) {
  const page = useDocumentInfo((s) => s.page);
  const zoom = useUi((s) => s.zoom);
  const editor = useEditorBridge((s) => s.editor);
  const widest = useDocumentInfo((s) => (s.sections.length > 0 ? widestPaper(s.sections) : 0));
  const area = useTextArea(editor, page, widest);
  /** From the edge of the widest page to that of the one with the cursor. */
  const inset = page ? twipsToPx((widest - page.width) / 2) * zoom : 0;
  const [newTab, setNewTab] = useState(0);
  const strip = useRef<HTMLDivElement>(null);

  // Follow the page when the canvas scrolls sideways or changes size.
  useEffect(() => {
    const area = canvas.current;
    if (!area) return;
    const follow = () => {
      const paper = area.querySelector(".page");
      if (!paper || !strip.current) return;
      // The vertical ruler stands between the edge of this one and the canvas.
      const from = strip.current.parentElement!.getBoundingClientRect().left;
      const left = paper.getBoundingClientRect().left - from;
      strip.current.style.transform = `translateX(${left + inset}px)`;
    };
    follow();
    area.addEventListener("scroll", follow);
    const observer = new ResizeObserver(follow);
    observer.observe(area);
    return () => {
      area.removeEventListener("scroll", follow);
      observer.disconnect();
    };
  }, [canvas, page, zoom, inset]);

  if (!page || !area) return <div className="ruler" />;
  const width = twipsToPx(page.width) * zoom;
  const left = twipsToPx(area.left) * zoom;
  const right = twipsToPx(page.width - area.right) * zoom;
  return (
    <div className="ruler" role="group" aria-label={vi.ruler.label}>
      <div className="ruler-strip" ref={strip} style={{ width }}>
        <div className="ruler-text" style={{ left, right }} />
        {ticks(left, width, zoom).map(({ n, at }) => (
          <span key={n} style={{ left: at }}>
            {n === 0 ? "" : Math.abs(n)}
          </span>
        ))}
        {editor && (
          <Handles
            editor={editor}
            area={area}
            paper={page.width}
            zoom={zoom}
            newTab={NEW_TABS[newTab]}
          />
        )}
      </div>
      <button
        type="button"
        className="ruler-next-tab"
        title={vi.ruler.nextTab(vi.tabs.aligns[NEW_TABS[newTab]])}
        aria-label={vi.ruler.nextTab(vi.tabs.aligns[NEW_TABS[newTab]])}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setNewTab((newTab + 1) % NEW_TABS.length)}
      >
        <TabShape align={NEW_TABS[newTab]} />
      </button>
    </div>
  );
}

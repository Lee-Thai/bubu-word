import { useEffect, useMemo, useRef } from "react";
import { pageBoxes, sectionLayouts } from "../../shared/document/pageBoxes";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { usePageRoom } from "../../shared/state/pageRoom";
import { useUi } from "../../shared/state/ui";
import { ticks } from "./ticks";
import "./ruler.css";

/**
 * Vertical ruler in centimeters, beside the page with the cursor, or the one in view when
 * the cursor is scrolled away. Zero is where the text area of that page starts.
 */
export function VerticalRuler({ canvas }: { canvas: React.RefObject<HTMLElement | null> }) {
  const sections = useDocumentInfo((s) => s.sections);
  const evenAndOdd = useDocumentInfo((s) => s.evenAndOdd);
  const { regions, pages, current } = usePageRoom();
  const zoom = useUi((s) => s.zoom);
  const strip = useRef<HTMLDivElement>(null);
  const boxes = useMemo(
    () =>
      sections.length > 0 ? pageBoxes(sectionLayouts(sections, regions), pages, evenAndOdd) : [],
    [sections, regions, pages, evenAndOdd],
  );
  // Pages can go away before the current one is known again.
  const box = boxes[Math.min(current, boxes.length - 1)];

  // Follow the page when the canvas scrolls or changes size.
  useEffect(() => {
    const area = canvas.current;
    if (!area || !box) return;
    const follow = () => {
      const paper = area.querySelector(".page");
      if (!paper || !strip.current) return;
      const top = paper.getBoundingClientRect().top - area.getBoundingClientRect().top;
      strip.current.style.transform = `translateY(${top + box.top * zoom}px)`;
    };
    follow();
    area.addEventListener("scroll", follow);
    const observer = new ResizeObserver(follow);
    observer.observe(area);
    return () => {
      area.removeEventListener("scroll", follow);
      observer.disconnect();
    };
  }, [canvas, box, zoom]);

  if (!box) return <div className="ruler-vertical" />;
  const height = (box.bottom - box.top) * zoom;
  const top = (box.textTop - box.top) * zoom;
  const bottom = (box.bottom - box.textBottom) * zoom;
  return (
    <div className="ruler-vertical" role="img" aria-label={vi.ruler.vertical}>
      <div className="ruler-strip" ref={strip} style={{ height }}>
        <div className="ruler-text" style={{ top, bottom }} />
        {ticks(top, height, zoom).map(({ n, at }) => (
          <span key={n} style={{ top: at }}>
            {n === 0 ? "" : Math.abs(n)}
          </span>
        ))}
      </div>
    </div>
  );
}

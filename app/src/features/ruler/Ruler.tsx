import { useEffect, useRef } from "react";
import { twipsToPx } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { useUi } from "../../shared/state/ui";
import "./ruler.css";

const CM = 96 / 2.54;

/** Horizontal ruler in centimeters. Zero is the left margin, as in Word. */
export function Ruler({ canvas }: { canvas: React.RefObject<HTMLElement | null> }) {
  const page = useDocumentInfo((s) => s.page);
  const zoom = useUi((s) => s.zoom);
  const strip = useRef<HTMLDivElement>(null);

  // Follow the page when the canvas scrolls sideways or changes size.
  useEffect(() => {
    const area = canvas.current;
    if (!area) return;
    const follow = () => {
      const paper = area.querySelector(".page");
      if (!paper || !strip.current) return;
      const left = paper.getBoundingClientRect().left - area.getBoundingClientRect().left;
      strip.current.style.transform = `translateX(${left}px)`;
    };
    follow();
    area.addEventListener("scroll", follow);
    const observer = new ResizeObserver(follow);
    observer.observe(area);
    return () => {
      area.removeEventListener("scroll", follow);
      observer.disconnect();
    };
  }, [canvas, page, zoom]);

  if (!page) return <div className="ruler" />;
  const width = twipsToPx(page.width) * zoom;
  const left = twipsToPx(page.marginLeft + page.gutter) * zoom;
  const right = twipsToPx(page.marginRight) * zoom;
  const unit = CM * zoom;
  const marks = [];
  for (let n = -Math.floor(left / unit); left + n * unit <= width; n++) {
    marks.push(
      <span key={n} style={{ left: left + n * unit }}>
        {n === 0 ? "" : Math.abs(n)}
      </span>,
    );
  }
  return (
    <div className="ruler" role="img" aria-label={vi.ruler.label}>
      <div className="ruler-strip" ref={strip} style={{ width }}>
        <div className="ruler-text" style={{ left, right }} />
        {marks}
      </div>
    </div>
  );
}

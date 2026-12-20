import { useEffect, useRef } from "react";
import type { DocxBlock, PageSetup, Pages, Region } from "../../../ipc/types";
import { findHeader, headerLine, REGIONS } from "../../../shared/document/headers";
import { twipsToPx } from "../../../shared/document/units";
import { vi } from "../../../shared/i18n/vi";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { usePageRoom } from "../../../shared/state/pageRoom";
import { shownPages, useRegion } from "../../../shared/state/region";
import { numberStyle, pageWith } from "./numbers";
import { RegionEditor } from "./RegionEditor";
import "./regions.css";

/** A new key for new content. Blocks are never changed, only replaced. */
const keys = new WeakMap<DocxBlock[], number>();
let lastKey = 0;
function keyOf(blocks: DocxBlock[]) {
  if (!keys.has(blocks)) keys.set(blocks, ++lastKey);
  return keys.get(blocks);
}

const EMPTY: DocxBlock[] = [headerLine()];

interface Props {
  page: PageSetup;
  onChange: () => void;
}

/** Headers and footers in the margins of the page. */
export function Regions({ page, onChange }: Props) {
  const headers = useDocumentInfo((s) => s.headers);
  const evenAndOdd = useDocumentInfo((s) => s.evenAndOdd);
  const active = useRegion((s) => s.active);
  const count = usePageRoom((s) => s.count);
  const root = useRef<HTMLDivElement>(null);

  const used: Pages[] = ["default"];
  if (page.titlePage) used.push("first");
  if (evenAndOdd) used.push("even");

  // Room for the tallest ones. Sizes are compared with the page, which may be zoomed.
  useEffect(() => {
    const area = root.current;
    const paper = area?.parentElement;
    if (!area || !paper) return;
    const measure = () => {
      const { width } = paper.getBoundingClientRect();
      if (width === 0) return;
      const scale = page.width / width;
      const tallest = (selector: string) =>
        Math.max(
          0,
          ...[...area.querySelectorAll(selector)].map((el) =>
            Math.round(el.getBoundingClientRect().height * scale),
          ),
        );
      const header = tallest('[data-region="header"]:not([data-pages="first"])');
      const firstHeader = tallest('[data-region="header"][data-pages="first"]');
      const footer = tallest('[data-region="footer"]');
      const room = usePageRoom.getState();
      if (
        room.header !== header ||
        room.firstHeader !== firstHeader ||
        room.footer !== footer
      ) {
        room.set({ header, firstHeader, footer });
      }
    };
    const observer = new ResizeObserver(measure);
    for (const el of area.querySelectorAll(".region")) observer.observe(el);
    measure();
    return () => observer.disconnect();
  });

  const editorFor = (region: Region, pages: Pages) => {
    const isActive = active?.region === region && active.pages === pages;
    const blocks = findHeader(headers, region, pages)?.blocks;
    if (!isActive && (!blocks || !used.includes(pages))) return null;
    const shown = active?.region === region ? isActive : shownPages(region) === pages;
    const content = blocks ?? EMPTY;
    return (
      <RegionEditor
        key={`${region}-${pages}-${keyOf(content)}`}
        at={{ region, pages }}
        blocks={content}
        active={isActive}
        shown={shown}
        style={{
          left: twipsToPx(page.marginLeft + page.gutter),
          right: twipsToPx(page.marginRight),
          [region === "header" ? "top" : "bottom"]: twipsToPx(
            region === "header" ? page.headerDistance : page.footerDistance,
          ),
        }}
        numbers={numberStyle(pageWith(region, pages, count, page, evenAndOdd), count, page)}
        onChange={onChange}
      />
    );
  };

  return (
    <div ref={root} className="regions">
      {REGIONS.flatMap((region) =>
        (["default", "first", "even"] as const).map((pages) => editorFor(region, pages)),
      )}
      {active && (
        <div className={`region-edge ${active.region}`} aria-hidden>
          <span>{vi.regions.title(active.region, active.pages, used.length > 1)}</span>
        </div>
      )}
    </div>
  );
}

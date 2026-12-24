import { useEffect, useRef } from "react";
import type { DocxBlock, HeaderFooter, Section } from "../../../ipc/types";
import { findHeader, headerLine, REGIONS } from "../../../shared/document/headers";
import type { PageBox, SectionLayout } from "../../../shared/document/pageBoxes";
import { twipsToPx } from "../../../shared/document/units";
import { vi } from "../../../shared/i18n/vi";
import { usePageRoom } from "../../../shared/state/pageRoom";
import { isLinked, useRegion } from "../../../shared/state/region";
import { measureRegions } from "./heights";
import { numberStyle } from "./numbers";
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
  sections: Section[];
  layouts: SectionLayout[];
  boxes: PageBox[];
  evenAndOdd: boolean;
  onChange: () => void;
}

/**
 * Editors of the headers and footers of all sections. Only the one that is being edited is
 * shown, on its page. `PageFrames` copies them all, and their heights are measured here.
 */
export function Regions({ sections, layouts, boxes, evenAndOdd, onChange }: Props) {
  const active = useRegion((s) => s.active);
  const root = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);

  // Room for the tallest ones.
  useEffect(() => {
    const area = root.current;
    if (!area || !probe.current) return;
    const measure = () => {
      const regions = measureRegions(area, probe.current!, sections, layouts, evenAndOdd);
      if (!regions) return;
      const room = usePageRoom.getState();
      if (JSON.stringify(room.regions) !== JSON.stringify(regions)) room.set({ regions });
    };
    const observer = new ResizeObserver(measure);
    for (const el of area.querySelectorAll(".region")) observer.observe(el);
    measure();
    return () => observer.disconnect();
  });

  const editorFor = (header: HeaderFooter, owner: number) => {
    const { region, pages, blocks } = header;
    const isActive = active?.region === region && active.pages === pages && active.owner === owner;
    // Unseen ones have the width of their own section, for measuring.
    const box = isActive ? boxes[Math.min(active.index, boxes.length - 1)] : boxes[0];
    const { page } = sections[isActive ? box.section : owner];
    const layout = layouts[isActive ? box.section : owner];
    const below = boxes[boxes.length - 1].bottom - box.bottom;
    return (
      <RegionEditor
        key={`${owner}-${region}-${pages}-${keyOf(blocks)}`}
        header={header}
        owner={owner}
        active={isActive}
        style={{
          left: layout.textLeft,
          width: layout.textRight - layout.textLeft,
          ...(region === "header"
            ? { top: box.top + twipsToPx(page.headerDistance) }
            : { bottom: below + twipsToPx(page.footerDistance) }),
        }}
        numbers={numberStyle(box.number, boxes.length, page)}
        box={box}
        onChange={onChange}
      />
    );
  };

  /** Those of some section, with the one that is being written for the first time. */
  const headersOfSection = ({ headers }: Section, owner: number) => {
    const isNew = active?.owner === owner && !findHeader(headers, active.region, active.pages);
    const all = isNew ? [...headers, { region: active.region, pages: active.pages, blocks: EMPTY }] : headers;
    return REGIONS.flatMap((region) =>
      (["default", "first", "even"] as const).flatMap((pages) => findHeader(all, region, pages) ?? []),
    );
  };

  const place = active && boxes[Math.min(active.index, boxes.length - 1)];
  const several =
    evenAndOdd || (active !== null && !!sections[Math.min(active.section, sections.length - 1)].page.titlePage);

  return (
    <div ref={root} className="regions">
      {sections.flatMap((section, owner) =>
        headersOfSection(section, owner).map((header) => editorFor(header, owner)),
      )}
      <div ref={probe} className="region-probe" aria-hidden />
      {active && place && (
        <div
          className={`region-edge ${active.region}`}
          style={{
            top: active.region === "header" ? place.textTop : place.textBottom,
            left: place.left,
            width: place.right - place.left,
          }}
          aria-hidden
        >
          <span>
            {vi.regions.title(active.region, active.pages, several)}
            {sections.length > 1 && vi.regions.ofSection(active.section + 1, isLinked(active))}
          </span>
        </div>
      )}
    </div>
  );
}


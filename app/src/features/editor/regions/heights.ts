import type { Pages, Region, Section } from "../../../ipc/types";
import type { RegionHeights, SectionLayout } from "../../../shared/document/pageBoxes";
import { ownerOf } from "../../../shared/document/sections";
import { TWIPS_PER_PX } from "../../../shared/document/units";
import { pageScale } from "../tabs/layout";
import { copyOfRegion } from "./copies";

const widthOf = ({ textLeft, textRight }: SectionLayout) => textRight - textLeft;

/**
 * Heights of the headers and footers of every section, in twips. One that is taken over by
 * a section with wider or narrower pages wraps differently there, so it is measured again
 * in `probe`. Null while nothing is laid out.
 */
export function measureRegions(
  area: HTMLElement,
  probe: HTMLElement,
  sections: Section[],
  layouts: SectionLayout[],
  evenAndOdd: boolean,
): RegionHeights[] | null {
  const scale = pageScale(area);
  if (scale === 0) return null;
  const height = (el: Element) => Math.round((el.getBoundingClientRect().height / scale) * TWIPS_PER_PX);

  const heightIn = (index: number, region: Region, pages: Pages): number => {
    const owner = ownerOf(sections, index, region, pages);
    if (owner === null) return 0;
    const el = area.querySelector<HTMLElement>(
      `.region[data-region="${region}"][data-pages="${pages}"][data-owner="${owner}"]`,
    );
    if (!el) return 0;
    const width = widthOf(layouts[index]);
    if (Math.abs(parseFloat(el.style.width) - width) < 0.1) return height(el);
    probe.style.width = `${width}px`;
    probe.replaceChildren(copyOfRegion(region, pages, owner) ?? "");
    const found = height(probe);
    probe.replaceChildren();
    return found;
  };

  return sections.map(({ page }, i) => {
    const usual = (region: Region) =>
      Math.max(heightIn(i, region, "default"), evenAndOdd ? heightIn(i, region, "even") : 0);
    const first = (region: Region) => (page.titlePage ? heightIn(i, region, "first") : 0);
    return {
      header: usual("header"),
      firstHeader: first("header"),
      footer: Math.max(usual("footer"), first("footer")),
    };
  });
}

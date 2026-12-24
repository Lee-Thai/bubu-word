import type { FlowPage } from "../../ipc/layout";
import type { PageSetup, Pages, Section } from "../../ipc/types";
import { effectivePage, firstPageExtra } from "./page";
import { twipsToPx } from "./units";

/** Space between two sheets of paper on the screen, in CSS pixels. */
const GAP = 24;

/** Heights of the tallest header and footer of a section, in twips. */
export interface RegionHeights {
  header: number;
  /** Height of the header on the first page, if it has its own. */
  firstHeader: number;
  footer: number;
}

/** The pages of a section on the screen, in CSS pixels from the left edge of the widest one. */
export interface SectionLayout {
  /** With the margins that the text really has. */
  page: PageSetup;
  /** How much less room the first page has, in twips. */
  extra: number;
  left: number;
  right: number;
  textLeft: number;
  textRight: number;
}

const NO_REGIONS: RegionHeights = { header: 0, firstHeader: 0, footer: 0 };

/** Width of the widest paper, in twips. All others stand in the middle of it. */
export const widestPaper = (sections: Section[]) => Math.max(...sections.map((s) => s.page.width));

export function sectionLayouts(sections: Section[], heights: RegionHeights[] = []): SectionLayout[] {
  const widest = widestPaper(sections);
  return sections.map(({ page: setup }, i) => {
    const { header, firstHeader, footer } = heights[i] ?? NO_REGIONS;
    const page = effectivePage(setup, header, footer);
    const left = twipsToPx((widest - page.width) / 2);
    const right = left + twipsToPx(page.width);
    return {
      page,
      extra: setup.titlePage ? firstPageExtra(setup, header, firstHeader, footer) : 0,
      left,
      right,
      textLeft: left + twipsToPx(page.marginLeft),
      textRight: right - twipsToPx(page.marginRight),
    };
  });
}

/** A page on the screen, in CSS pixels from the top of the first and the left of the widest one. */
export interface PageBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The area for text, between the margins. */
  textLeft: number;
  textRight: number;
  textTop: number;
  textBottom: number;
  /** Index of its section. */
  section: number;
  /** The number on the page. */
  number: number;
  /** Which header and footer it has. */
  pages: Pages;
}

/** Numbers go on from section to section, unless one starts anew or wants an odd or even one. */
function numberOf(last: number, { numberStart, start }: PageSetup): number {
  const number = numberStart ?? last + 1;
  const isWrong = (start === "oddPage" && number % 2 === 0) || (start === "evenPage" && number % 2 !== 0);
  return isWrong && last > 0 ? number + 1 : number;
}

/** Places the pages below each other. */
export function pageBoxes(
  layouts: SectionLayout[],
  pages: Pick<FlowPage, "section" | "first">[],
  evenAndOdd: boolean,
): PageBox[] {
  let top = 0;
  let number = 0;
  return pages.map(({ section: found, first }) => {
    // The sections can be newer than the pages.
    const section = Math.min(found, layouts.length - 1);
    const { page, extra, left, right, textLeft, textRight } = layouts[section];
    const bottom = top + twipsToPx(page.height);
    number = first ? numberOf(number, page) : number + 1;
    const kind = first && page.titlePage ? "first" : evenAndOdd && number % 2 === 0 ? "even" : "default";
    const box: PageBox = {
      left, right, textLeft, textRight, top, bottom,
      textTop: top + twipsToPx(page.marginTop + (first ? extra : 0)),
      textBottom: bottom - twipsToPx(page.marginBottom),
      section, number, pages: kind,
    };
    top = bottom + GAP;
    return box;
  });
}

/** Index of the page at a height. The space below a page belongs to it. */
export function pageAt(boxes: Pick<PageBox, "top">[], y: number): number {
  const next = boxes.findIndex((box) => box.top > y);
  return Math.max(0, next < 0 ? boxes.length - 1 : next - 1);
}

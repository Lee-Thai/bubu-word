import type { NumberFormat, PageSetup } from "../../ipc/types";

export const TWIPS_PER_CM = 1440 / 2.54;

/** The least room for text in each direction, as in Word. */
export const MIN_TEXT = 720;

export const PAPERS = {
  a4: { width: 11906, height: 16838 },
  letter: { width: 12240, height: 15840 },
} as const;
export type Paper = keyof typeof PAPERS;

export type Margins = Pick<PageSetup, "marginTop" | "marginRight" | "marginBottom" | "marginLeft">;

const cm = (value: number) => Math.round(value * TWIPS_PER_CM);
const margins = (top: number, right: number, bottom: number, left: number): Margins => ({
  marginTop: cm(top), marginRight: cm(right), marginBottom: cm(bottom), marginLeft: cm(left),
});

/** `office` follows Decree 30/2020 on official documents. The others are those of Word. */
export const MARGINS = {
  office: margins(2, 2, 2, 3),
  normal: margins(2.54, 2.54, 2.54, 2.54),
  narrow: margins(1.27, 1.27, 1.27, 1.27),
  wide: margins(2.54, 5.08, 2.54, 5.08),
};

export const isLandscape = ({ width, height }: PageSetup) => width > height;

/** Width of the text area. */
export const textWidth = (page: PageSetup) =>
  page.width - page.marginLeft - page.marginRight - page.gutter;

export function paperOf({ width, height }: PageSetup): Paper | null {
  const [short, long] = [Math.min(width, height), Math.max(width, height)];
  // Apps round the sizes in different ways.
  const near = (a: number, b: number) => Math.abs(a - b) <= 20;
  const names = Object.keys(PAPERS) as Paper[];
  return names.find((n) => near(PAPERS[n].width, short) && near(PAPERS[n].height, long)) ?? null;
}

/** Shrinks margins that leave too little room for text on a smaller paper. */
function fitted(page: PageSetup): PageSetup {
  const fit = (a: number, b: number, room: number) => {
    const factor = Math.min(1, Math.max(0, room - MIN_TEXT) / Math.max(1, a + b));
    return [Math.floor(a * factor), Math.floor(b * factor)];
  };
  const [marginTop, marginBottom] = fit(page.marginTop, page.marginBottom, page.height);
  const [marginLeft, marginRight] = fit(page.marginLeft, page.marginRight, page.width - page.gutter);
  return { ...page, marginTop, marginRight, marginBottom, marginLeft };
}

export function withPaper(page: PageSetup, paper: Paper): PageSetup {
  const { width, height } = PAPERS[paper];
  return fitted(
    isLandscape(page) ? { ...page, width: height, height: width } : { ...page, width, height },
  );
}

/** Turns the paper. The margins turn with it, the same way as in Word. */
export function withOrientation(page: PageSetup, landscape: boolean): PageSetup {
  if (isLandscape(page) === landscape) return page;
  const { width, height, marginTop, marginRight, marginBottom, marginLeft } = page;
  const turned = landscape
    ? { marginTop: marginRight, marginRight: marginBottom, marginBottom: marginLeft, marginLeft: marginTop }
    : { marginTop: marginLeft, marginRight: marginTop, marginBottom: marginRight, marginLeft: marginBottom };
  return fitted({ ...page, width: height, height: width, ...turned });
}

const OPPOSITE = {
  marginTop: "marginBottom", marginBottom: "marginTop",
  marginLeft: "marginRight", marginRight: "marginLeft",
} as const;

/** The widest a margin can be while there is still room for text. */
export function maxMargin(page: PageSetup, side: keyof Margins): number {
  const vertical = side === "marginTop" || side === "marginBottom";
  const room = vertical ? page.height : page.width - page.gutter;
  return room - page[OPPOSITE[side]] - MIN_TEXT;
}

/**
 * The margins around the text. As in Word, a header or footer that does not fit into its
 * margin pushes the text away. The gutter is part of the left margin.
 */
export function effectivePage(page: PageSetup, header: number, footer: number): PageSetup {
  const limit = page.height - MIN_TEXT;
  const marginTop = Math.min(limit, Math.max(page.marginTop, page.headerDistance + header));
  const marginBottom = Math.min(
    Math.max(0, limit - marginTop),
    Math.max(page.marginBottom, page.footerDistance + footer),
  );
  return {
    ...page,
    marginTop: Math.ceil(marginTop),
    marginBottom: Math.ceil(marginBottom),
    marginLeft: page.marginLeft + page.gutter,
    gutter: 0,
  };
}

/** How much lower the text starts on the first page, because only its header is so tall. */
export const firstPageExtra = (page: PageSetup, header: number, firstHeader: number, footer: number) =>
  Math.max(
    0,
    effectivePage(page, firstHeader, footer).marginTop - effectivePage(page, header, footer).marginTop,
  );

const ROMAN: [number, string][] = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"],
  [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

function roman(n: number): string {
  let out = "";
  for (const [value, digits] of ROMAN) {
    for (; n >= value; n -= value) out += digits;
  }
  return out;
}

/** After z comes aa, then bb, as in Word. */
const letters = (n: number) =>
  String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);

export function formatNumber(n: number, format: NumberFormat): string {
  if (format === "decimal" || n < 1 || n > 9999) return String(n);
  const text = format.endsWith("Roman") ? roman(n) : letters(n);
  return format.startsWith("upper") ? text.toUpperCase() : text;
}

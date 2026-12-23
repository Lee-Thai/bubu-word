import type { Layout } from "../state/region";
import type {
  Align,
  DocxBlock,
  DocxInline,
  DocxParagraph,
  HeaderFooter,
  Pages,
  Region,
} from "../../ipc/types";

export const REGIONS: Region[] = ["header", "footer"];

export const findHeader = (headers: HeaderFooter[], region: Region, pages: Pages) =>
  headers.find((h) => h.region === region && h.pages === pages);

export function withHeader(
  headers: HeaderFooter[],
  region: Region,
  pages: Pages,
  blocks: DocxBlock[],
  part = findHeader(headers, region, pages)?.part,
): HeaderFooter[] {
  const old = findHeader(headers, region, pages);
  const next = { ...(part && { part }), region, pages, blocks };
  return old ? headers.map((h) => (h === old ? next : h)) : [...headers, next];
}

/** One line without the spacing that the text of the document has. */
export const headerLine = (content: DocxInline[] = [], align?: Align): DocxParagraph => ({
  type: "paragraph",
  props: { ...(align && { align }), spaceAfter: 0, line: { value: 240, rule: "auto" } },
  content,
});

/** Whether a field code gives the number of the page or the number of pages. */
export function fieldKind(code: string): "page" | "pages" | null {
  const name = /^\s*(\w+)/.exec(code)?.[1].toUpperCase();
  return name === "PAGE" ? "page" : name === "NUMPAGES" ? "pages" : null;
}

export const isEmpty = (blocks: DocxBlock[]) =>
  blocks.every((b) => b.type === "paragraph" && b.content.length === 0 && !b.props.borders);

export type NumberStyle = "plain" | "word" | "total" | "wordTotal";
export const NUMBER_STYLES: NumberStyle[] = ["plain", "word", "total", "wordTotal"];

export interface NumberPlace {
  region: Region;
  align: "left" | "center" | "right";
}

export interface PageNumbers extends NumberPlace {
  style: NumberStyle;
}

const isNumber = (inline: DocxInline) => inline.type === "field" && fieldKind(inline.code) !== null;
const isPageNumber = (inline: DocxInline) =>
  inline.type === "field" && fieldKind(inline.code) === "page";

/** Words that only belong to a page number, so they go away with it. */
const ONLY_NUMBER = /^[\s\-–—|/.]*(trang|page)?[\s\-–—|/.]*(trên|trong|of)?[\s\-–—|/.]*$/i;

const textOf = (content: DocxInline[]) =>
  content.map((i) => (i.type === "text" ? i.text : i.type === "field" ? "" : "\u{fffc}")).join("");

export function pageNumberInlines(style: NumberStyle, word: string): DocxInline[] {
  const text = (value: string): DocxInline => ({ type: "text", text: value, props: {} });
  const field = (code: string): DocxInline => ({ type: "field", code, text: "1", props: {} });
  return [
    ...(style === "word" || style === "wordTotal" ? [text(`${word} `)] : []),
    field("PAGE"),
    ...(style === "total" || style === "wordTotal" ? [text("/"), field("NUMPAGES")] : []),
  ];
}

/** Where the page numbers are, judged by the header or footer of most pages. */
export function findPageNumbers(headers: HeaderFooter[]): PageNumbers | null {
  for (const region of REGIONS) {
    const blocks = findHeader(headers, region, "default")?.blocks ?? [];
    for (const block of blocks) {
      if (block.type !== "paragraph" || !block.content.some(isPageNumber)) continue;
      const { align } = block.props;
      const word = /trang|page/i.test(textOf(block.content));
      const total = block.content.filter(isNumber).length > 1;
      return {
        region,
        align: align === "center" || align === "right" ? align : "left",
        style: total ? (word ? "wordTotal" : "total") : word ? "word" : "plain",
      };
    }
  }
  return null;
}

function withoutNumbers(blocks: DocxBlock[]): DocxBlock[] {
  const rest = blocks.flatMap((block): DocxBlock[] => {
    if (block.type !== "paragraph" || !block.content.some(isPageNumber)) return [block];
    if (ONLY_NUMBER.test(textOf(block.content))) return [];
    return [{ ...block, content: block.content.filter((i) => !isNumber(i)) }];
  });
  return rest.length > 0 ? rest : [headerLine()];
}

/** Takes the page numbers away and leaves everything else. */
export const removePageNumbers = (headers: HeaderFooter[]): HeaderFooter[] =>
  headers.map((h) => {
    const has = h.blocks.some((b) => b.type === "paragraph" && b.content.some(isPageNumber));
    return has ? { ...h, blocks: withoutNumbers(h.blocks) } : h;
  });

/**
 * Puts page numbers in a place, instead of those that are there. They come first in a
 * header and last in a footer. With `first`, the first page gets one as well.
 */
export function placePageNumbers(
  headers: HeaderFooter[],
  { region, align, style }: PageNumbers,
  word: string,
  first: boolean,
): HeaderFooter[] {
  let next = removePageNumbers(headers);
  const pages: Pages[] = ["default"];
  if (first) pages.push("first");
  if (findHeader(next, region, "even")) pages.push("even");
  for (const kind of pages) {
    const line = headerLine(pageNumberInlines(style, word), align);
    const old = findHeader(next, region, kind)?.blocks ?? [];
    const blocks = isEmpty(old) ? [line] : region === "header" ? [line, ...old] : [...old, line];
    next = withHeader(next, region, kind, blocks);
  }
  return next;
}

/** Starts the first page with what the others have, where it has nothing of its own yet. */
export function withFirstPage(headers: HeaderFooter[]): HeaderFooter[] {
  let next = headers;
  for (const region of REGIONS) {
    const usual = findHeader(headers, region, "default");
    const first = findHeader(headers, region, "first");
    if (usual && (!first || isEmpty(first.blocks))) {
      next = withHeader(next, region, "first", usual.blocks, usual.part);
    }
  }
  return next;
}

/** Whether the first page has the same as the others, apart from page numbers. */
export function sameFirstPage(headers: HeaderFooter[]): boolean {
  const plain = removePageNumbers(headers);
  return REGIONS.every((region) => {
    const [first, usual] = (["first", "default"] as const).map(
      (pages) => findHeader(plain, region, pages)?.blocks ?? [],
    );
    return (
      (isEmpty(first) && isEmpty(usual)) || JSON.stringify(first) === JSON.stringify(usual)
    );
  });
}

/** Whether the first page is the only one without a number. */
export const hidesFirstNumber = ({ page, headers }: Layout, region: Region): boolean =>
  page.titlePage &&
  !findHeader(headers, region, "first")?.blocks.some(
    (b) => b.type === "paragraph" && b.content.some(isPageNumber),
  );

/** Sets the page numbers of a document, with the option to leave out the first page. */
export function withPageNumbers(
  layout: Layout,
  numbers: PageNumbers,
  hideFirst: boolean,
  word: string,
): Layout {
  const { page, headers } = layout;
  if (hideFirst) {
    // Only the number should be missing there, not the rest.
    const base = removePageNumbers(page.titlePage ? headers : withFirstPage(headers));
    return {
      page: page.titlePage ? page : { ...page, titlePage: true },
      headers: placePageNumbers(base, numbers, word, false),
    };
  }
  const titlePage = page.titlePage && !sameFirstPage(headers);
  return {
    page: titlePage === page.titlePage ? page : { ...page, titlePage },
    headers: placePageNumbers(headers, numbers, word, titlePage),
  };
}

// Mirrors the serde output of crates/bubu-docx-model. Lengths are twips, sizes half-points.
export type Align = "left" | "center" | "right" | "justify";

export interface LineSpacing {
  value: number;
  rule: "auto" | "exact" | "atLeast";
}

export interface ListRef {
  numId: number;
  level: number;
}

/** Width in eighths of a point, distance from the text in points. */
export interface ParagraphBorder {
  style: string;
  size: number;
  color?: string;
  space: number;
}

export type ParagraphBorders = {
  [K in "top" | "left" | "bottom" | "right" | "between"]?: ParagraphBorder;
} & { extra?: string[] };

export type TabAlign = "left" | "center" | "right" | "decimal" | "bar" | "clear";
export type TabLeader = "dot" | "hyphen" | "underscore" | "heavy" | "middleDot";

export interface TabStop {
  /** Twips from the left margin, not from the indent of the paragraph. */
  pos: number;
  /** `clear` takes away a stop of the style. Tabs do not stop at a `bar`. */
  align: TabAlign;
  leader?: TabLeader;
}

export interface ParagraphProps {
  style?: string;
  align?: Align;
  indentLeft?: number;
  indentRight?: number;
  indentFirst?: number;
  /** Added to those of the style. */
  tabs?: TabStop[];
  spaceBefore?: number;
  spaceAfter?: number;
  /** No spacing towards neighbors of the same style. */
  contextualSpacing?: boolean;
  keepNext?: boolean;
  keepLines?: boolean;
  pageBreakBefore?: boolean;
  widowControl?: boolean;
  line?: LineSpacing;
  list?: ListRef;
  borders?: ParagraphBorders;
  /** Formatting of the paragraph mark: list numbers and empty lines use it. */
  mark?: RunProps;
  /** Name of a bookmark around the paragraph that is not in the file yet. */
  bookmark?: string;
  extra?: string[];
}

export type VertAlign = "super" | "sub";

export interface RunProps {
  style?: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: string;
  vertAlign?: VertAlign;
  font?: string;
  /** Font of Korean, Chinese and Japanese characters, if it is not that of the styles. */
  fontAsian?: string;
  size?: number;
  color?: string;
  highlight?: string;
  /** Background color of any kind, below the highlight. */
  shading?: string;
  extra?: string[];
}

export type OpaqueKind =
  | "table"
  | "image"
  | "link"
  | "note"
  | "section"
  | "marker"
  | "other";

/** What is cut off at each side, in 1/1000 percent. */
export interface Crop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type FloatReference =
  | "page" | "margin" | "column" | "character" | "paragraph" | "line"
  | "leftMargin" | "rightMargin" | "topMargin" | "bottomMargin" | "insideMargin" | "outsideMargin";

/** A distance in EMU, or an alignment that replaces it. */
export interface FloatPosition {
  from: FloatReference;
  offset: number;
  align?: "left" | "right" | "top" | "bottom" | "center" | "inside" | "outside";
}

export interface FloatPlace {
  behind: boolean;
  /** Pictures with a higher number cover the others. */
  order: number;
  x: FloatPosition;
  y: FloatPosition;
}

/** Size of the visible part in EMU. The id is the path inside the package. */
export interface DocxImage {
  type: "image";
  id: string;
  width: number;
  height: number;
  crop?: Crop;
  /** Set when it stands in front of or behind the text instead of in it. */
  float?: FloatPlace;
  /** The run it was read from. */
  xml?: string;
}

/** Clockwise from the left: left, top, right, bottom. All lengths of drawings are in EMU. */
export interface ShapeText {
  blocks: DocxBlock[];
  insets: [number, number, number, number];
  anchor: "top" | "center" | "bottom";
}

export interface ShapeStroke {
  color: string;
  width: number;
  dash: "solid" | "dot" | "dash" | "dashDot";
  startArrow: boolean;
  endArrow: boolean;
}

export interface DocxShape {
  kind: "line" | "rect" | "roundRect" | "ellipse";
  /** From the corner of the drawing. Lines start here and may go to the left or up. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** In 1/60000 of a degree. */
  rotation: number;
  fill?: string;
  stroke?: ShapeStroke;
  text?: ShapeText;
}

/** Lines and boxes drawn in Word, for display. */
export interface DocxDrawing {
  width: number;
  height: number;
  /** Set when it does not stand in the text. */
  float?: FloatPlace;
  shapes: DocxShape[];
}

/** An address outside the file, the name of a bookmark inside, or both. */
export interface DocxLink {
  url?: string;
  anchor?: string;
  tooltip?: string;
  extra?: [string, string][];
}

/** A page number or the number of pages. */
export interface DocxField {
  type: "field";
  /** The field code, such as ` PAGE `. */
  code: string;
  /** What Word showed last. */
  text: string;
  props: RunProps;
}

/** In text, `\n` is a line break and `\f` a page break. */
export type DocxInline =
  | { type: "text"; text: string; props: RunProps; link?: DocxLink }
  | DocxImage
  | DocxField
  | { type: "opaque"; kind: OpaqueKind; xml: string; text: string; drawing?: DocxDrawing };

export interface DocxParagraph {
  type: "paragraph";
  props: ParagraphProps;
  content: DocxInline[];
}

export interface DocxOpaqueBlock {
  type: "opaque";
  kind: OpaqueKind;
  xml: string;
  preview: string[][];
  /** What a section break says about the text above it. Its `xml` is empty when it is new. */
  section?: Section;
}

/** Width in eighths of a point. The styles `nil` and `none` mean no border. */
export interface Border {
  style: string;
  size: number;
  color?: string;
}

export type Side = "top" | "left" | "bottom" | "right";
export type BorderSide = Side | "insideH" | "insideV";
export type Borders = { [K in BorderSide]?: Border } & { extra?: string[] };
export type CellMargins = { [K in Side]?: number };

export interface TableProps {
  style?: string;
  align?: Align;
  indent?: number;
  borders?: Borders;
  cellMargins?: CellMargins;
  extra?: string[];
}

export type CellAlign = "top" | "center" | "bottom";

export interface CellProps {
  colSpan: number;
  rowSpan: number;
  borders?: Borders;
  shading?: string;
  vAlign?: CellAlign;
  margins?: CellMargins;
  extra?: string[];
}

export interface DocxTableCell {
  props: CellProps;
  blocks: DocxBlock[];
}

export interface DocxTableRow {
  height?: { value: number; exact: boolean };
  /** Repeats at the top of every page the table is on. */
  header?: boolean;
  /** Stays on one page. */
  cantSplit?: boolean;
  cells: DocxTableCell[];
  extra?: string[];
}

export interface DocxTable {
  type: "table";
  props: TableProps;
  grid: number[];
  rows: DocxTableRow[];
}

/** A table of contents. All text of an entry links to its heading. */
export interface DocxToc {
  type: "toc";
  /** The field code, such as ` TOC \\o "1-3" `. */
  code: string;
  /** Raw properties of the container Word knows ready-made ones by. */
  sdt?: string;
  entries: Omit<DocxParagraph, "type">[];
}

export type DocxBlock = DocxParagraph | DocxTable | DocxToc | DocxOpaqueBlock;

export interface TableStyle {
  id: string;
  name: string;
  isDefault: boolean;
  borders: Borders;
  cellMargins: CellMargins;
  /** How a paragraph without a style of its own looks inside such a table. */
  paragraph: ParagraphProps;
  run: RunProps;
}

export interface DocxStyle {
  id: string;
  name: string;
  kind: "paragraph" | "character";
  isDefault: boolean;
  paragraph: ParagraphProps;
  run: RunProps;
}

export interface NumberingLevel {
  format: string;
  text: string;
  start: number;
  indentLeft: number;
  indentFirst: number;
  /** What stands between the number and the text. A tab, unless told otherwise. */
  suffix?: "tab" | "space" | "nothing";
  /** Which part of the number stands at the start of the line. */
  align?: Align;
  tabs?: TabStop[];
  /** Covers the formatting of the paragraph mark. */
  run?: RunProps;
}

export interface NumberingDef {
  numId: number;
  abstractId: number;
  restart: boolean;
  levels: NumberingLevel[];
  added: boolean;
}

export interface PageSetup {
  width: number;
  height: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  /** Room for the binding, next to the left margin. */
  gutter: number;
  /** From the edge of the paper. */
  headerDistance: number;
  footerDistance: number;
  /** The first page has a header and footer of its own. */
  titlePage: boolean;
  /** Number of the first page. Without it, the pages of the section before go on. */
  numberStart?: number;
  numberFormat: NumberFormat;
  /** Where the section starts, on the next page unless it says something else. */
  start?: SectionStart;
}

export type SectionStart = "nextPage" | "continuous" | "evenPage" | "oddPage";

/** A part of the document with paper, headers and footers of its own. */
export interface Section {
  page: PageSetup;
  /** Only its own. Those that are missing are taken over from the section before. */
  headers: HeaderFooter[];
}

export type NumberFormat = "decimal" | "lowerRoman" | "upperRoman" | "lowerLetter" | "upperLetter";

export type Region = "header" | "footer";
export type Pages = "default" | "first" | "even";

export interface HeaderFooter {
  region: Region;
  pages: Pages;
  blocks: DocxBlock[];
  /** The part of the file it was read from. Copies keep it, for the raw XML inside. */
  part?: string;
}

export interface DocxDocument {
  blocks: DocxBlock[];
  styles: DocxStyle[];
  tableStyles: TableStyle[];
  numbering: NumberingDef[];
  /** Of the last section. Those before it are in the blocks that end them. */
  page: PageSetup;
  headers: HeaderFooter[];
  /** Even pages have a header and footer of their own. */
  evenAndOdd: boolean;
  /** Older files line up table text with the body text, so borders stand in the margin. */
  tablesOutdented: boolean;
  /** Distance of the tab stops every paragraph has after its own. */
  defaultTab: number;
  /** Adds the spacing of two paragraphs. Otherwise the larger one counts. */
  spacingAdded: boolean;
}

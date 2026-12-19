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

export interface ParagraphProps {
  style?: string;
  align?: Align;
  indentLeft?: number;
  indentRight?: number;
  indentFirst?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  line?: LineSpacing;
  list?: ListRef;
  /** Formatting of the paragraph mark: list numbers and empty lines use it. */
  mark?: RunProps;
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
  | "pageBreak"
  | "section"
  | "marker"
  | "other";

export type DocxInline =
  | { type: "text"; text: string; props: RunProps }
  | { type: "opaque"; kind: OpaqueKind; xml: string; text: string };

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
}

export type DocxBlock = DocxParagraph | DocxOpaqueBlock;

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
}

export interface DocxDocument {
  blocks: DocxBlock[];
  styles: DocxStyle[];
  numbering: NumberingDef[];
  page: PageSetup;
}

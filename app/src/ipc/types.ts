// Mirrors the serde output of crates/bubu-docx-model.
export interface DocxRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export interface DocxParagraph {
  type: "paragraph";
  runs: DocxRun[];
}

export type DocxBlock = DocxParagraph;

export interface DocxDocument {
  blocks: DocxBlock[];
}

import { create } from "zustand";
import type {
  DocxDocument,
  DocxStyle,
  NumberingDef,
  PageSetup,
  TableStyle,
} from "../../ipc/types";

interface DocumentInfo {
  /** Changes with every opened document. Also proves that pasted raw XML is our own. */
  token: string;
  styles: DocxStyle[];
  tableStyles: TableStyle[];
  numbering: NumberingDef[];
  page: PageSetup | null;
  tablesOutdented: boolean;
  spacingAdded: boolean;
  load: (doc: DocxDocument) => void;
  addNumbering: (def: Omit<NumberingDef, "numId" | "abstractId">) => number;
}

/** Parts of the open document that live outside the editor content. */
export const useDocumentInfo = create<DocumentInfo>((set, get) => ({
  token: "",
  styles: [],
  tableStyles: [],
  numbering: [],
  page: null,
  tablesOutdented: false,
  spacingAdded: false,
  load: ({ styles, tableStyles, numbering, page, tablesOutdented, spacingAdded }) =>
    set({
      token: crypto.randomUUID(),
      styles,
      tableStyles,
      numbering,
      page,
      tablesOutdented,
      spacingAdded,
    }),
  addNumbering: (def) => {
    const { numbering } = get();
    const numId = Math.max(0, ...numbering.map((n) => n.numId)) + 1;
    const abstractId = Math.max(0, ...numbering.map((n) => n.abstractId)) + 1;
    set({ numbering: [...numbering, { ...def, numId, abstractId }] });
    return numId;
  },
}));

/** Style of a paragraph, falling back to the document default. */
export function paragraphStyle(
  styles: DocxStyle[],
  id: string | null | undefined,
): DocxStyle | undefined {
  const paragraphs = styles.filter((s) => s.kind === "paragraph");
  return (
    (id ? paragraphs.find((s) => s.id === id) : undefined) ??
    paragraphs.find((s) => s.isDefault)
  );
}

/** Finds a style by its English name. Ids depend on the language of Word. */
export function styleByName(styles: DocxStyle[], name: string) {
  const wanted = name.toLowerCase();
  return styles.find(
    (s) => s.kind === "paragraph" && s.name.toLowerCase() === wanted,
  );
}

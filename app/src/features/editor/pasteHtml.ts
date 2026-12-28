import { Fragment, Slice, type Node, type ResolvedPos } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { composeHangul } from "../../shared/document/hangul";
import { createList } from "./extensions/lists";
import { parseColor } from "./extensions/runStyle";
import { isOwnTable, prepareTable } from "./tables/pasteTable";

const STYLE_NAMES: Record<string, string> = {
  H1: "heading 1",
  H2: "heading 2",
  H3: "heading 3",
  H4: "heading 4",
  H5: "heading 5",
  H6: "heading 6",
  BLOCKQUOTE: "Quote",
};

const BLOCKS = "p,div,ul,ol,li,table,h1,h2,h3,h4,h5,h6,blockquote";

/** Stands for a tab until the HTML is parsed, which turns real tabs into spaces. */
const TAB = "\uE009";

/** Plain text becomes one paragraph per line, blank lines included, formatted like its place. */
function parsePastedText(
  text: string,
  $context: ResolvedPos,
  _plain: boolean,
  view: EditorView,
): Slice {
  const { schema, storedMarks } = view.state;
  const marks = storedMarks ?? $context.marks();
  const attrs = $context.parent.type.name === "paragraph" ? $context.parent.attrs : null;
  const paragraphs = composeHangul(text)
    .split(/\r\n?|\n/)
    .map((line) => schema.nodes.paragraph.create(attrs, line ? schema.text(line, marks) : null));
  return new Slice(Fragment.from(paragraphs), 1, 1);
}

/** Puts the tabs back that `flattenPastedHtml` marked. */
function restoreTabs(slice: Slice): Slice {
  const restore = (fragment: Fragment): Fragment => {
    const nodes: Node[] = [];
    fragment.forEach((node) => {
      nodes.push(
        node.isText
          ? node.type.schema.text(node.text!.replaceAll(TAB, "\t"), node.marks)
          : node.copy(restore(node.content)),
      );
    });
    return Fragment.from(nodes);
  };
  return new Slice(restore(slice.content), slice.openStart, slice.openEnd);
}

/** Turns tables into lines with tabs between the cells. */
function flattenTables(dom: Document, tables: HTMLTableElement[]) {
  for (const table of tables) {
    const rows = [...table.rows].map((row) => {
      const line = dom.createElement("p");
      [...row.cells].forEach((cell, i) => {
        if (i > 0) line.append(TAB);
        const blocks = [...cell.querySelectorAll(BLOCKS)].filter((b) => !b.querySelector(BLOCKS));
        if (blocks.length === 0) line.append(...cell.childNodes);
        blocks.forEach((block, j) => {
          if (j > 0) line.append(" ");
          line.append(...block.childNodes);
        });
      });
      return line;
    });
    table.replaceWith(...rows);
  }
}

/** Turns pasted headings, quotes and nested lists into flat paragraphs. */
export function flattenPastedHtml(html: string): string {
  const dom = new DOMParser().parseFromString(composeHangul(html), "text/html");
  dom.querySelectorAll("script, style, meta, link, title").forEach((el) => el.remove());

  for (const tab of dom.querySelectorAll<HTMLElement>("[style*=mso-tab-count]")) {
    const count = /mso-tab-count:\s*(\d+)/.exec(tab.getAttribute("style")!)?.[1];
    tab.replaceChildren(TAB.repeat(Math.min(Number(count ?? 1), 20)));
  }
  // Only from Word: web pages give all their text a background.
  if (html.includes("urn:schemas-microsoft-com:office")) {
    for (const span of dom.querySelectorAll<HTMLElement>("span[style*=background]")) {
      const color = parseColor(span.style.backgroundColor);
      if (color) span.dataset.shading = color;
    }
  }
  const foreign = [...dom.querySelectorAll("table")].filter((table) => !isOwnTable(table));
  // Tables in other tables or in lists mostly serve layout. From the inside out, so a
  // nested one is part of its cell by then.
  const isNested = (table: Element) => table.parentElement?.closest("table, li") != null;
  flattenTables(dom, foreign.filter(isNested).reverse());
  for (const table of foreign) if (table.isConnected) prepareTable(table, html);

  for (const list of dom.querySelectorAll("ul, ol")) {
    // Nested lists are handled together with their outermost list.
    if (list.parentElement?.closest("ul, ol")) continue;
    const numId = createList(list.tagName === "OL" ? "decimal" : "bullet");
    const paragraphs: HTMLElement[] = [];
    collectItems(list, 0, (item, level) => {
      item.dataset.list = String(numId);
      item.dataset.level = String(Math.min(level, 8));
      paragraphs.push(item);
    });
    list.replaceWith(...paragraphs);
  }

  for (const el of dom.querySelectorAll<HTMLElement>(Object.keys(STYLE_NAMES).join(","))) {
    const targets = [...el.querySelectorAll<HTMLElement>("p")];
    if (targets.length === 0) {
      const p = dom.createElement("p");
      p.style.textAlign = el.style.textAlign;
      p.append(...el.childNodes);
      el.replaceWith(p);
      targets.push(p);
    }
    for (const p of targets) p.dataset.styleName = STYLE_NAMES[el.tagName];
  }
  return dom.body.innerHTML;
}

function collectItems(
  list: Element,
  level: number,
  add: (item: HTMLElement, level: number) => void,
) {
  for (const item of list.children) {
    if (item.matches("ul, ol")) {
      collectItems(item, level + 1, add);
      continue;
    }
    const paragraph = item.ownerDocument.createElement("p");
    const nested: Element[] = [];
    for (const child of [...item.childNodes]) {
      if (child instanceof Element && child.matches("ul, ol")) nested.push(child);
      // Unwrap blocks such as <li><p>text</p></li>.
      else if (child instanceof Element && child.matches(BLOCKS)) {
        paragraph.append(...child.childNodes);
      } else paragraph.append(child);
    }
    add(paragraph, level);
    for (const child of nested) collectItems(child, level + 1, add);
  }
}

export const pasteProps = {
  clipboardTextParser: parsePastedText,
  transformPasted: restoreTabs,
  transformPastedHTML: flattenPastedHtml,
};

import { createList } from "./extensions/lists";

const STYLE_NAMES: Record<string, string> = {
  H1: "heading 1",
  H2: "heading 2",
  H3: "heading 2",
  H4: "heading 2",
  H5: "heading 2",
  H6: "heading 2",
  BLOCKQUOTE: "Quote",
};

const BLOCKS = "p,div,ul,ol,li,table,h1,h2,h3,h4,h5,h6,blockquote";

/** Turns pasted headings, quotes and nested lists into flat paragraphs. */
export function flattenPastedHtml(html: string): string {
  const dom = new DOMParser().parseFromString(html, "text/html");
  dom.querySelectorAll("script, style, meta, link, title").forEach((el) => el.remove());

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

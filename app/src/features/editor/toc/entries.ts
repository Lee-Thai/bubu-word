import { Fragment, type Mark, type Node, type Schema } from "@tiptap/pm/model";
import type { PageSetup, TabStop } from "../../../ipc/types";
import { textWidth } from "../../../shared/document/page";
import { effectiveTabs } from "../../../shared/document/tabs";
import { vi } from "../../../shared/i18n/vi";
import { styleByName, useDocumentInfo } from "../../../shared/state/documentInfo";

export interface Entry {
  level: number;
  text: string;
  bookmark: string;
  page: string;
}

const levelOfEntry = (node: Node) => {
  const { styles } = useDocumentInfo.getState();
  const name = styles.find((s) => s.id === node.attrs.style)?.name ?? "";
  return Number(/^toc (\d)$/i.exec(name)?.[1] ?? 0);
};

/** Tab stops for the page number, at the right margin. */
function stops(attrs: Node["attrs"], page: PageSetup | null): TabStop[] | null {
  const pos = page ? textWidth(page) : 9026;
  const right = effectiveTabs(attrs).filter((t) => t.align === "right").pop();
  if (!attrs.tabs && right) return null;
  return [{ pos, align: "right", leader: right ? right.leader : "dot" }];
}

const plain = (marks: readonly Mark[] | undefined) =>
  (marks ?? []).filter((m) => m.type.name !== "link");

/**
 * Lines of a table of contents. They look like the lines of the same level in `old`, so
 * that formatting survives when the headings change. `page` is the one they are on.
 */
export function entryNodes(
  schema: Schema,
  entries: Entry[],
  old: Node | null,
  page: PageSetup | null,
): Fragment {
  const { styles } = useDocumentInfo.getState();
  const like = new Map<number, Node>();
  old?.forEach((line) => {
    const level = levelOfEntry(line);
    if (!like.has(level)) like.set(level, line);
  });
  const { paragraph } = schema.nodes;

  const line = (level: number, content: (first: readonly Mark[], last: readonly Mark[]) => Node[]) => {
    const same = like.get(level);
    // A new level takes over how the text looks, but not its place.
    const model = same ?? old?.firstChild;
    const attrs = same
      ? { ...same.attrs }
      : {
          style: styleByName(styles, `toc ${level}`)?.id ?? null,
          line: model?.attrs.line ?? null,
          mark: model?.attrs.mark ?? null,
        };
    const tabs = stops({ tabs: null, ...attrs }, page);
    return paragraph.create(
      { ...attrs, tabs, bookmark: null },
      content(plain(model?.firstChild?.marks), plain(model?.lastChild?.marks)),
    );
  };

  if (entries.length === 0) {
    return Fragment.from(line(1, (marks) => [schema.text(vi.toc.empty, marks)]));
  }
  const style = (node: Node | null | undefined) =>
    node?.marks.find((m) => m.type.name === "link")?.attrs.charStyle ?? null;
  return Fragment.fromArray(
    entries.map(({ level, text, bookmark, page }) =>
      line(level, (first, last) => {
        // Word colors the heading as a link, but not the dots and the page.
        const model = like.get(level) ?? old?.firstChild;
        const link = (part: Node | null | undefined) =>
          schema.marks.link.create({ anchor: bookmark, charStyle: style(part) });
        const parts = [
          schema.text(text, link(model?.firstChild).addToSet(first)),
          schema.text(`\t${page}`, link(model?.lastChild).addToSet(last)),
        ];
        const content: Node[] = [];
        // Equal neighbors are one text, which `create` does not take care of.
        Fragment.fromArray(parts).forEach((node) => void content.push(node));
        return content;
      }),
    ),
  );
}

// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { DocxBlock, DocxDocument, ParagraphProps } from "../../ipc/types";
import { openInEditor, testDocument, textBlock } from "./testing";

const block = (props: ParagraphProps): DocxBlock => ({
  type: "paragraph",
  props,
  content: [{ type: "text", text: "a", props: {} }],
});

/** Spacing in points that the page shows around each paragraph. */
function shown(editor: ReturnType<typeof openInEditor>["editor"]) {
  return [...editor.view.dom.querySelectorAll("p")].map((p) => {
    const get = (side: string) => {
      const css = p.style.getPropertyValue(`--${side}`) || p.style.getPropertyValue(`--space-${side}`);
      return css ? parseFloat(css) * 0.75 : 0;
    };
    return [get("before"), get("after")];
  });
}

const open = (blocks: DocxBlock[], rest: Partial<DocxDocument> = {}) =>
  openInEditor({ ...testDocument(blocks), ...rest });
const spacing = (blocks: DocxBlock[], rest?: Partial<DocxDocument>) =>
  shown(open(blocks, rest).editor);

// All numbers were measured in Word 16.
const AFTER_10 = { spaceAfter: 200 };
const BEFORE_20 = { spaceBefore: 400 };
const CONTEXTUAL = { contextualSpacing: true };

describe("spacing between paragraphs", () => {
  it("is the larger of both", () => {
    expect(spacing([block(AFTER_10), block(BEFORE_20)])).toEqual([[0, 10], [10, 0]]);
    expect(spacing([block({ spaceAfter: 400 }), block({ spaceBefore: 200 })])).toEqual([
      [0, 20], [0, 0],
    ]);
  });

  it("is the sum in files of old versions that ask for it", () => {
    expect(spacing([block(AFTER_10), block(BEFORE_20)], { spacingAdded: true })).toEqual([
      [0, 10], [20, 0],
    ]);
  });

  it("goes away between paragraphs of one style when asked for", () => {
    const after = { ...AFTER_10, ...CONTEXTUAL };
    const before = { ...BEFORE_20, ...CONTEXTUAL };
    expect(spacing([block(after), block(before)])).toEqual([[0, 0], [0, 0]]);
    expect(spacing([block(after), block(BEFORE_20)])).toEqual([[0, 0], [10, 0]]);
    expect(spacing([block(AFTER_10), block(before)])).toEqual([[0, 10], [0, 0]]);
    expect(spacing([block(after), block({ ...before, style: "Quote" })])).toEqual([
      [0, 10], [10, 0],
    ]);
    expect(spacing([block(after), block(before)], { spacingAdded: true })).toEqual([
      [0, 0], [0, 0],
    ]);
  });

  it("follows the styles", () => {
    const doc = testDocument([]);
    const styles = doc.styles.map((s) =>
      s.id === "Normal" ? { ...s, paragraph: { spaceAfter: 200 } } : s);
    expect(spacing([textBlock("a"), block(BEFORE_20)], { styles })).toEqual([[0, 0], [10, 0]]);
    const none = block({ ...BEFORE_20, style: "Quote" });
    expect(spacing([none, none], { styles })).toEqual([[20, 0], [20, 0]]);
  });

  it("is not shared with a table, but inside of its cells", () => {
    const blocks = [block(AFTER_10), block(BEFORE_20)];
    const cells = [{ props: { colSpan: 1, rowSpan: 1 }, blocks }];
    const table = (style?: string): DocxBlock =>
      ({ type: "table", props: { style }, grid: [5000], rows: [{ cells }] });
    const around = [block(AFTER_10), table(), block(BEFORE_20)];
    expect(spacing(around)).toEqual([[0, 10], [0, 10], [10, 0], [20, 0]]);
    // The style of the table says 0 after, which own formatting overrides.
    expect(spacing([table("LiBang")])).toEqual([[0, 10], [10, 0]]);
  });

  it("is kept up to date", () => {
    const { editor } = open([block(AFTER_10), block(BEFORE_20)]);
    editor.commands.setTextSelection(2);
    editor.commands.setParagraphProps({ spaceAfter: 0 });
    expect(shown(editor)).toEqual([[0, 0], [20, 0]]);
    editor.commands.undo();
    expect(shown(editor)).toEqual([[0, 10], [10, 0]]);
    editor.commands.insertContentAt(1, "typed ");
    expect(shown(editor)).toEqual([[0, 10], [10, 0]]);
    editor.commands.setTextSelection(2);
    editor.commands.splitBlock();
    expect(shown(editor)).toEqual([[0, 10], [0, 10], [10, 0]]);
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize + 1);
    editor.commands.joinBackward();
    expect(shown(editor)).toEqual([[0, 10], [10, 0]]);
    // The same paragraph again in place of itself.
    const { doc, tr } = editor.state;
    const start = doc.child(0).nodeSize;
    editor.view.dispatch(tr.replaceWith(start, doc.content.size, doc.child(1).copy()));
    expect(shown(editor)).toEqual([[0, 10], [10, 0]]);
  });

  it("stays in the file as it was", () => {
    const blocks = [
      block({ ...AFTER_10, ...CONTEXTUAL }),
      block({ ...BEFORE_20, contextualSpacing: false }),
    ];
    expect(open(blocks).blocks()).toEqual(blocks);
  });
});

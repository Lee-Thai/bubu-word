// @vitest-environment jsdom
import { NodeSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import type { DocxBlock, HeaderFooter, PageSetup, Section } from "../../../ipc/types";
import { sectionSpots } from "../../../shared/document/sections";
import { changeLayout, useRegion } from "../../../shared/state/region";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { useEditorBridge } from "../../../shared/state/editorBridge";
import { withOrientation } from "../../../shared/document/page";
import { contentToBlocks } from "../contentToDocx";
import { openInEditor, testDocument, textBlock } from "../testing";

const base = testDocument([]).page;
const header = (text: string, region: HeaderFooter["region"] = "header"): HeaderFooter => ({
  region, pages: "default", blocks: [textBlock(text)],
});
const breakOf = (page: Partial<PageSetup> = {}, headers: HeaderFooter[] = []): DocxBlock => ({
  type: "opaque", kind: "section", xml: "<w:p/>", preview: [],
  section: { page: { ...base, ...page }, headers },
});

function start(blocks: DocxBlock[], headers: HeaderFooter[] = []) {
  const doc = { ...testDocument(blocks), headers };
  useDocumentInfo.getState().load(doc);
  useRegion.setState({ active: null, read: null });
  const { editor } = openInEditor(doc);
  return {
    editor,
    sections: (): Section[] => sectionSpots(editor.state.doc).map(({ page, headers }) => ({ page, headers })),
    /** Texts of the paragraphs, and a line for each break. */
    text: () =>
      contentToBlocks(editor.getJSON())
        .map((b) => (b.type === "opaque" ? "---" : b.type === "table" ? "table"
          : b.type === "paragraph" ? b.content.map((i) => (i.type === "text" ? i.text : "?")).join("") : "?"))
        .join("|"),
    press: (key: string) =>
      editor.view.someProp("handleKeyDown", (f) => f(editor.view, new KeyboardEvent("keydown", { key }))) ?? false,
  };
}

describe("the mark of a break", () => {
  it("fits into the margin of its section, also after that changes", () => {
    const { editor } = start([textBlock("Một"), breakOf({ marginLeft: 1500 }), textBlock("Hai")]);
    useEditorBridge.setState({ body: editor });
    const name = () => editor.view.dom.querySelector<HTMLElement>(".opaque-section span")!;
    expect(name().style.maxWidth).toBe("100px");
    editor.commands.setTextSelection(2);
    changeLayout(({ page }) => ({ page: { ...page, marginLeft: 750 } }));
    expect(name().style.maxWidth).toBe("50px");
    expect(name().title).toBe(name().textContent);
    useEditorBridge.setState({ body: null });
  });
});

describe("a click on the mark of a break", () => {
  it("selects this break, so that it can be deleted", () => {
    const { editor, text } = start([textBlock("a"), breakOf(), textBlock("b"), breakOf(), textBlock("c")]);
    const names = [...editor.view.dom.querySelectorAll(".opaque-section span")];
    names[1].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(sectionSpots(editor.state.doc)[1].pos);
    editor.commands.deleteSelection();
    expect(text()).toBe("a|---|b|c");
  });
});

describe("breaking a section", () => {
  it("divides a paragraph and leaves headers with the first part", () => {
    const { editor, sections, text } = start([textBlock("abcd")], [header("H")]);
    editor.commands.setTextSelection(3);
    expect(editor.commands.insertSectionBreak("nextPage")).toBe(true);
    expect(text()).toBe("ab|---|cd");
    expect(sections().map((s) => s.headers.length)).toEqual([1, 0]);
    expect(sections()[1].page).toMatchObject({ start: "nextPage", titlePage: false });
    expect(editor.state.selection.$from.parent.textContent).toBe("cd");
    editor.commands.undo();
    expect(text()).toBe("abcd");
    expect(sections()).toEqual([{ page: base, headers: [header("H")] }]);
    editor.commands.redo();
    expect(sections()).toHaveLength(2);
  });

  it("does not need an empty line between paragraphs", () => {
    const { editor, text } = start([textBlock("ab"), textBlock("cd")]);
    editor.commands.setTextSelection(5);
    editor.commands.insertSectionBreak("continuous");
    expect(text()).toBe("ab|---|cd");
  });

  it("puts a line where nothing else can hold the break", () => {
    const { editor, text } = start([textBlock("ab")]);
    editor.commands.setTextSelection(1);
    editor.commands.insertSectionBreak("nextPage");
    expect(text()).toBe("|---|ab");
    editor.commands.insertSectionBreak("nextPage");
    expect(text()).toBe("|---||---|ab");
  });

  it("only gives the first part its first page and its number", () => {
    const { editor, sections } = start([textBlock("ab"), breakOf({ titlePage: true, numberStart: 5 }), textBlock("cd")]);
    editor.commands.setTextSelection(2);
    editor.commands.insertSectionBreak("nextPage");
    const [first, second] = sections().map((s) => s.page);
    expect(first).toMatchObject({ titlePage: true, numberStart: 5 });
    expect(second.titlePage).toBe(false);
    expect(second).not.toHaveProperty("numberStart");
  });

  it("is not possible in a table", () => {
    const { editor } = start([textBlock("ab")]);
    editor.commands.insertTable(2, 2);
    expect(editor.can().insertSectionBreak("nextPage")).toBe(false);
  });
});

describe("removing a break", () => {
  const three = () =>
    start([
      textBlock("a"), breakOf({}, [header("H"), header("F", "footer")]),
      textBlock("b"), breakOf({ width: 16838, height: 11906 }, [header("H2")]), textBlock("c"),
    ]);

  it("hands the headers on to the next section", () => {
    const { editor, sections, text, press } = three();
    // At the start of "b".
    editor.commands.setTextSelection(5);
    expect(editor.state.selection.$from.parent.textContent).toBe("b");
    expect(press("Backspace")).toBe(true);
    expect(text()).toBe("a|b|---|c");
    // Its own one is still there, and the one it took over as well.
    expect(sections()[0].headers).toEqual([header("H2"), header("F", "footer")]);
    expect(sections()[0].page.width).toBe(16838);
    editor.commands.undo();
    expect(text()).toBe("a|---|b|---|c");
    expect(sections()[1].headers).toEqual([header("H2")]);
  });

  it("goes away with Delete before it, and with its text", () => {
    const { editor, text, sections, press } = three();
    editor.commands.setTextSelection(2);
    expect(press("Delete")).toBe(true);
    expect(text()).toBe("a|b|---|c");
    editor.commands.undo();
    editor.commands.selectAll();
    editor.commands.insertContent("x");
    expect(sections()).toHaveLength(1);
    expect(sections()[0].headers).toEqual([header("H2"), header("F", "footer")]);
  });

  it("works from the menu in every section", () => {
    const { editor, text } = three();
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.commands.removeSectionBreak();
    expect(text()).toBe("a|---|b|c");
    editor.commands.setTextSelection(1);
    editor.commands.removeSectionBreak();
    expect(text()).toBe("a|b|c");
    expect(editor.commands.removeSectionBreak()).toBe(false);
  });

  it("keeps a line for the break and one after it", () => {
    const { editor, text } = start([textBlock("a"), breakOf(), textBlock("b")]);
    editor.view.dispatch(editor.state.tr.delete(4, 7));
    expect(text()).toBe("a|---|");
    editor.view.dispatch(editor.state.tr.delete(0, 3));
    expect(text()).toBe("|---|");
  });
});

describe("removing one of several breaks", () => {
  /** Page starts of all sections. The first one has none. */
  const starts = (sections: Section[]) => sections.map(({ page }) => page.start);
  const three = () =>
    start([
      textBlock("a"), breakOf(), textBlock("b"), breakOf({ start: "nextPage", marginLeft: 1000 }), textBlock("c"),
    ]);

  it.each(["menu", "Delete", "Backspace", "selection"])("leaves the kind of the other: %s", (how) => {
    const { editor, sections, text, press } = three();
    // The last section goes on the same page, with other margins.
    editor.commands.setSections(
      sections().map((s, i) => (i === 2 ? { ...s, page: { ...s.page, start: "continuous", marginLeft: 700 } } : s)),
    );
    if (how === "selection") {
      editor.chain().setTextSelection({ from: 6, to: 9 }).deleteSelection().run();
    } else {
      editor.commands.setTextSelection(how === "Backspace" ? 9 : 6);
      if (how === "menu") editor.commands.removeSectionBreak();
      else expect(press(how)).toBe(true);
    }
    expect(text().split("---")).toHaveLength(2);
    expect(starts(sections())).toEqual([undefined, "nextPage"]);
    expect(sections()[1].page.marginLeft).toBe(700);
    editor.commands.undo();
    expect(starts(sections())).toEqual([undefined, "nextPage", "continuous"]);
  });

  it("gives the first section no start", () => {
    const { editor, sections } = three();
    editor.commands.setTextSelection(1);
    editor.commands.removeSectionBreak();
    expect(starts(sections())[0]).toBeUndefined();
  });

  it("removes the one that is selected", () => {
    for (const [index, left] of ["a|b|---|c|---|d", "a|---|b|c|---|d", "a|---|b|---|c|d"].entries()) {
      const { editor, text } = start([
        textBlock("a"), breakOf(), textBlock("b"), breakOf(), textBlock("c"), breakOf(), textBlock("d"),
      ]);
      const { pos } = sectionSpots(editor.state.doc)[index];
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos!)));
      editor.commands.removeSectionBreak();
      expect(text()).toBe(left);
    }
  });
});

describe("paper", () => {
  it("changes only for the section with the cursor, or all that are selected", () => {
    const { editor, sections } = start([textBlock("a"), breakOf(), textBlock("b"), breakOf(), textBlock("c")]);
    useEditorBridge.setState({ body: editor });
    const turn = (landscape: boolean) =>
      changeLayout((now) => ({ page: withOrientation(now.page, landscape) }));
    const wide = () => sections().map(({ page }) => page.width > page.height);
    editor.commands.setTextSelection(5);
    turn(true);
    expect(wide()).toEqual([false, true, false]);
    editor.commands.undo();
    expect(wide()).toEqual([false, false, false]);
    editor.commands.selectAll();
    turn(true);
    expect(wide()).toEqual([true, true, true]);
    useEditorBridge.setState({ body: null });
  });

  it("is written with the break it belongs to", () => {
    const blocks = [textBlock("a"), breakOf({ marginLeft: 999 }, [header("H")]), textBlock("b")];
    const { editor } = start(blocks);
    expect(contentToBlocks(editor.getJSON())[1]).toEqual(blocks[1]);
  });
});

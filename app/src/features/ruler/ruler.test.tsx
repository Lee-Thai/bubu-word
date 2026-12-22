// @vitest-environment jsdom
import { act } from "react";
import { CellSelection } from "@tiptap/pm/tables";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import type { ParagraphProps } from "../../ipc/types";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { useUi } from "../../shared/state/ui";
import { openInEditor, testDocument, textBlock } from "../editor/testing";
import { limited, moved, snap } from "./positions";
import { Ruler } from "./Ruler";
import { TabsDialog } from "./TabsDialog";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};

beforeEach(() => useUi.setState({ dialog: "none", zoom: 1 }));

function open(props: ParagraphProps[] = [{}]) {
  const opened = openInEditor(testDocument(props.map((p) => ({ ...textBlock("abc"), props: p }) as never)));
  opened.editor.commands.selectAll();
  useEditorBridge.setState({ editor: opened.editor });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  onTestFinished(() => {
    act(() => root.unmount());
    host.remove();
  });
  act(() => root.render(<><Ruler canvas={{ current: null }} /><TabsDialog /></>));
  const props_ = () => opened.blocks().map((b) => (b as { props: ParagraphProps }).props);
  return { ...opened, host, props: props_ };
}

/** Positions are in pixels from the left margin: 1 cm is 37.8. */
function drag(target: Element, from: number, to: number, y = 0, alt = false) {
  const at = (type: string, x: number, clientY = 0) =>
    new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY, altKey: alt });
  act(() => void target.dispatchEvent(at("pointerdown", from)));
  act(() => void window.dispatchEvent(at("pointermove", to, y)));
  act(() => void window.dispatchEvent(at("pointerup", to, y)));
}

const CM = 1440 / 2.54;
const cm = (value: number) => Math.round(value * CM);

describe("ruler", () => {
  it("moves the first line, the others or both", () => {
    const { host, props } = open([{}, { indentRight: 100 }]);
    drag(host.querySelector(".first")!, 0, 37.8);
    expect(props()).toEqual([{ indentFirst: cm(1) }, { indentFirst: cm(1), indentRight: 100 }]);
    drag(host.querySelector(".hanging")!, 0, 2 * 37.8);
    expect(props()[0]).toEqual({ indentLeft: cm(2), indentFirst: cm(1) - cm(2) });
    drag(host.querySelector(".left")!, 0, 37.8);
    expect(props()[0]).toEqual({ indentLeft: cm(3), indentFirst: cm(1) - cm(2) });
  });

  it("moves the right indent and leaves a plain click alone", () => {
    const { host, props, editor } = open();
    drag(host.querySelector(".right")!, 500, 500);
    expect(editor.can().undo()).toBe(false);
    drag(host.querySelector(".right")!, 500, 500 - 37.8);
    expect(props()[0].indentRight).toBeGreaterThan(cm(0.8));
    expect(props()[0].indentRight).toBeLessThan(cm(1.2));
  });

  it("adds, moves and removes tab stops of the chosen kind", () => {
    const { host, props } = open();
    act(() => host.querySelector<HTMLElement>(".ruler-next-tab")!.click());
    drag(host.querySelector(".ruler-track")!, 5 * 37.8, 5 * 37.8);
    expect(props()).toEqual([{ tabs: [{ pos: cm(5), align: "center" }] }]);
    drag(host.querySelector(".ruler-tab")!, 5 * 37.8, 6 * 37.8);
    expect(props()).toEqual([{ tabs: [{ pos: cm(6), align: "center" }] }]);
    drag(host.querySelector(".ruler-tab")!, 6 * 37.8, 6 * 37.8, 100);
    expect(props()).toEqual([{}]);
  });

  it("changes all selected cells", () => {
    const { editor, host, blocks } = open();
    act(() => {
      editor.commands.setTextSelection(1);
      editor.commands.insertTable(1, 2);
    });
    const cells: number[] = [];
    editor.state.doc.descendants((node, pos) => void (node.type.name === "tableCell" && cells.push(pos)));
    const { state, view } = editor;
    const selection = CellSelection.create(state.doc, cells[0], cells[1]);
    act(() => view.dispatch(state.tr.setSelection(selection)));
    drag(host.querySelector(".ruler-track")!, 2 * 37.8, 2 * 37.8);
    const tabs = JSON.stringify([{ pos: cm(2), align: "left" }]);
    expect(JSON.stringify(blocks()).split(tabs)).toHaveLength(3);
    expect(host.querySelectorAll(".ruler-tab")).toHaveLength(1);
  });

  it("edits all stops in a dialog", () => {
    const { host, props } = open([{ tabs: [{ pos: 1234, align: "left" }] }]);
    act(() => useUi.getState().setDialog("tabs"));
    const submit = () =>
      act(() => {
        const event = new Event("submit", { bubbles: true, cancelable: true });
        host.querySelector("form")!.dispatchEvent(event);
      });
    const set = (el: HTMLInputElement | HTMLSelectElement, value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
      });
    act(() => host.querySelector<HTMLElement>("form > .button")!.click());
    const input = () => host.querySelectorAll("input")[1];
    for (const wrong of ["", "abc", "-1", "99"]) {
      set(input(), wrong);
      submit();
      expect(host.querySelector("[role=alert]")).not.toBeNull();
    }
    set(input(), "15,5");
    set(host.querySelectorAll("select")[2], "right");
    set(host.querySelectorAll("select")[3], "dot");
    submit();
    expect(useUi.getState().dialog).toBe("none");
    // The first one keeps its exact place, although it shows only two decimals.
    expect(props()[0].tabs).toEqual([
      { pos: 1234, align: "left" },
      { pos: cm(15.5), align: "right", leader: "dot" },
    ]);
  });
});

describe("positions", () => {
  const area = { left: 1000, right: 10000 };
  const none = { left: 0, right: 0, first: 0 };

  it("catches quarters of a centimetre and the margins", () => {
    expect(snap(200, [], false)).toBe(142);
    expect(snap(8950, [0, 9000], false)).toBe(9000);
    expect(snap(200.4, [], true)).toBe(200);
  });

  it("stays on the paper and leaves room for text", () => {
    expect(limited("first", -5000, none, area, 11000)).toBe(-1000);
    expect(limited("left", -5000, { ...none, first: -500 }, area, 11000)).toBe(-500);
    expect(limited("left", 20000, none, area, 11000)).toBe(8640);
    expect(limited("right", 0, { ...none, left: 500 }, area, 11000)).toBe(860);
    expect(moved("right", 8000, none, 9000)).toEqual({ indentRight: 1000 });
  });
});

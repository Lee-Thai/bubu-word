// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished } from "vitest";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { openInEditor, testDocument, textBlock } from "../editor/testing";
import { LinkDialog, openLinkDialog } from "./LinkDialog";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};

function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

it("refuses wrong addresses, then makes the link and gives the page the focus back", () => {
  const { editor, blocks } = openInEditor(testDocument([textBlock("abc")]));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  onTestFinished(() => act(() => root.unmount()));
  useEditorBridge.setState({ editor });
  editor.commands.setTextSelection(4);
  let dialogWhenFocused: Element | null = host;
  editor.view.focus = () => void (dialogWhenFocused = document.querySelector("dialog"));

  act(() => root.render(<LinkDialog />));
  act(openLinkDialog);
  const [text, address] = document.querySelectorAll("input");
  expect(document.activeElement).toBe(address);
  const submit = () =>
    act(() => {
      const event = new Event("submit", { bubbles: true, cancelable: true });
      document.querySelector("form")!.dispatchEvent(event);
    });
  act(() => type(address, "javascript:x"));
  submit();
  expect(document.querySelector("[role=alert]")).not.toBeNull();
  act(() => type(address, "a.test"));
  act(() => type(text, "x"));
  submit();
  expect(dialogWhenFocused).toBeNull();
  expect(blocks()).toMatchObject([
    { content: [{ text: "abc" }, { text: "x", link: { url: "https://a.test" } }] },
  ]);
});

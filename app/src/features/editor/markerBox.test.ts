// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { NumberingLevel, ParagraphProps } from "../../ipc/types";
import { textWidth } from "../../shared/document/textWidth";
import { markerCss } from "./markerBox";
import { openInEditor, testDocument } from "./testing";

vi.mock("../../shared/document/textWidth", () => ({ textWidth: vi.fn() }));

/** Every character is 10 px (150 twips) wide. */
beforeEach(() => {
  vi.mocked(textWidth).mockReset().mockImplementation((text) => text.length * 10);
});

function place(text: string, level: Partial<NumberingLevel>, props: ParagraphProps = {}) {
  const { editor } = openInEditor(
    testDocument([{ type: "paragraph", props, content: [{ type: "text", text: "a", props: {} }] }]),
  );
  const css = markerCss(editor.state.doc.firstChild!, {
    text,
    level: { format: "decimal", text: "%1.", start: 1, indentLeft: 0, indentFirst: 0, ...level },
  });
  return { css, width: css["--marker-width"], end: css["--marker-end"] };
}

it("starts the text at the hanging indent", () => {
  expect(place("1.", { indentLeft: 720, indentFirst: -360 })).toMatchObject({
    width: "24px", end: "0px",
  });
});

it("goes on at the next stop after a number that is wider than its indent", () => {
  // 7 characters are 1050 twips, so the text starts at 1440.
  const wide = { indentLeft: 360, indentFirst: -360 };
  expect(place("Điều 1.", wide)).toMatchObject({ width: "96px", end: "72px" });
  const tabs = [{ pos: 1200, align: "left" as const }];
  expect(place("Điều 1.", { ...wide, tabs }).width).toBe("80px");
  expect(place("Điều 1.", wide, { tabs }).width).toBe("80px");
});

it("keeps numbers without a hanging indent apart from the text", () => {
  expect(place("1.", {}).width).toBe("48px");
  expect(place("1.", { indentFirst: 720 }).width).toBe("48px");
});

it("follows a number by a space or by nothing", () => {
  expect(place("1.", { suffix: "space" }).width).toBe("30px");
  expect(place("1.", { suffix: "nothing" }).width).toBe("20px");
});

it("lets numbers end at the start of the line", () => {
  const { css } = place("iii.", { align: "right", indentLeft: 720, indentFirst: -180 });
  expect(css).toMatchObject({ "--marker-shift": "-40px", "--marker-width": "52px", "--marker-end": "0px" });
});

it("formats the number like the list, then like the end of the paragraph", () => {
  const { css } = place(
    "1.",
    { run: { bold: true, size: 28 } },
    { mark: { size: 40, italic: true } },
  );
  expect(css).toMatchObject({
    "--marker-font-size": "14pt", "--marker-font-weight": "bold", "--marker-font-style": "italic",
  });
  expect(vi.mocked(textWidth).mock.calls[0][1]).toMatchObject({ size: 28, bold: true });
});

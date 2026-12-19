import { describe, expect, it } from "vitest";
import { docxToContent } from "./docxToContent";

describe("docxToContent", () => {
  it("maps runs to text nodes with marks", () => {
    const content = docxToContent({
      blocks: [
        {
          type: "paragraph",
          runs: [
            { text: "đậm", bold: true, italic: false, underline: false },
            { text: "thường", bold: false, italic: false, underline: false },
          ],
        },
      ],
    });
    expect(content.content?.[0].content).toEqual([
      { type: "text", text: "đậm", marks: [{ type: "bold" }] },
      { type: "text", text: "thường" },
    ]);
  });

  it("keeps empty paragraphs and turns newlines into hard breaks", () => {
    const content = docxToContent({
      blocks: [
        { type: "paragraph", runs: [] },
        {
          type: "paragraph",
          runs: [{ text: "a\nb", bold: false, italic: false, underline: false }],
        },
      ],
    });
    expect(content.content?.[0]).toEqual({ type: "paragraph" });
    expect(content.content?.[1].content?.map((n) => n.type)).toEqual([
      "text",
      "hardBreak",
      "text",
    ]);
  });
});

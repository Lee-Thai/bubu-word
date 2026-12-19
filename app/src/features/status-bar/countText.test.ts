// @vitest-environment jsdom
import { expect, it } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { countText } from "./countText";

it("counts Vietnamese words and characters", () => {
  const schema = new Schema({
    nodes: { doc: { content: "p+" }, p: { content: "text*" }, text: {} },
  });
  const p = (text: string) => schema.node("p", null, text ? schema.text(text) : undefined);
  // The second paragraph stores its accents separately.
  const doc = schema.node("doc", null, [p("Độc lập,  Tự do"), p("Hạnh".normalize("NFD")), p("")]);
  expect(countText(doc)).toEqual({ words: 5, characters: 19 });
});

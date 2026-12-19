import type { DocxStyle } from "../../ipc/types";
import { cssText, paragraphCss, runCss } from "./cssProps";

const SINGLE = { value: 240, rule: "auto" } as const;

/** CSS for the styles of a document. Paragraphs refer to them through `data-style`. */
export function styleSheet(styles: DocxStyle[]): string {
  return styles
    .flatMap((style) => {
      const id = CSS.escape(style.id);
      if (style.kind === "character") {
        return [`.doc-content [data-char-style="${id}"] { ${cssText(runCss(style.run))} }`];
      }
      const paragraph = paragraphCss({ line: SINGLE, ...style.paragraph });
      const rule = `{ ${cssText({ ...paragraph, ...runCss(style.run) })} }`;
      const rules = [`.doc-content p[data-style="${id}"] ${rule}`];
      if (style.isDefault) {
        rules.unshift(
          // Read-only tables have no paragraphs and take the font from here.
          `.doc-content { ${cssText(runCss(style.run))} }`,
          `.doc-content p:not([data-style]) ${rule}`,
        );
      }
      return rules;
    })
    .join("\n");
}

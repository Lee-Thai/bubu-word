import type { DocxStyle, TableStyle } from "../../ipc/types";
import { cssText, paragraphCss, styleRunCss } from "./cssProps";

const SINGLE = { value: 240, rule: "auto" } as const;

/** CSS for the styles of a document. Paragraphs refer to them through `data-style`. */
export function styleSheet(styles: DocxStyle[], tableStyles: TableStyle[]): string {
  const inTables = tableStyles.map(({ id, paragraph, run }) => {
    const css = cssText({ ...paragraphCss({ line: SINGLE, ...paragraph }), ...styleRunCss(run) });
    return `.doc-content [data-table-style="${CSS.escape(id)}"] p:not([data-style]) { ${css} }`;
  });
  return styles
    .flatMap((style) => {
      const id = CSS.escape(style.id);
      if (style.kind === "character") {
        return [`.doc-content [data-char-style="${id}"] { ${cssText(styleRunCss(style.run))} }`];
      }
      const paragraph = paragraphCss({ line: SINGLE, ...style.paragraph });
      const rule = `{ ${cssText({ ...paragraph, ...styleRunCss(style.run) })} }`;
      const rules = [`.doc-content p[data-style="${id}"] ${rule}`];
      if (style.isDefault) {
        rules.unshift(
          // Read-only tables have no paragraphs and take the font from here.
          `.doc-content { ${cssText(styleRunCss(style.run))} }`,
          `.doc-content p:not([data-style]) ${rule}`,
        );
      }
      return rules;
    })
    .concat(inTables)
    .join("\n");
}

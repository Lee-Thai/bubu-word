import type { NumberingDef, NumberingLevel } from "../../ipc/types";

const ROMAN: [number, string][] = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
  [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

function roman(n: number): string {
  let out = "";
  for (const [value, digits] of ROMAN) {
    while (n >= value) {
      out += digits;
      n -= value;
    }
  }
  return out;
}

/** Word continues after z with aa, bb, cc. */
const letters = (n: number) =>
  n < 1 ? "" : String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));

export function formatNumber(n: number, format: string): string {
  switch (format) {
    case "lowerLetter":
      return letters(n);
    case "upperLetter":
      return letters(n).toUpperCase();
    case "lowerRoman":
      return roman(n);
    case "upperRoman":
      return roman(n).toUpperCase();
    case "decimalZero":
      return String(n).padStart(2, "0");
    case "none":
      return "";
    default:
      return String(n);
  }
}

/** Counts list paragraphs in document order and gives each one its marker. */
export class ListCounter {
  private counts = new Map<number, (number | undefined)[]>();
  private seen = new Set<number>();
  private defs: Map<number, NumberingDef>;

  constructor(numbering: NumberingDef[]) {
    this.defs = new Map(numbering.map((def) => [def.numId, def]));
  }

  next(numId: number, level: number): { text: string; level: NumberingLevel } | null {
    const def = this.defs.get(numId);
    const current = def?.levels[level];
    if (!def || !current) return null;

    let counts = this.counts.get(def.abstractId);
    if (!counts || (def.restart && !this.seen.has(numId))) {
      counts = [];
      this.counts.set(def.abstractId, counts);
    }
    this.seen.add(numId);

    counts[level] = (counts[level] ?? current.start - 1) + 1;
    counts.length = level + 1;
    if (current.format === "bullet") return { text: current.text, level: current };

    const text = current.text.replace(/%([1-9])/g, (_, digit) => {
      const index = Number(digit) - 1;
      const { format, start } = def.levels[index] ?? current;
      return formatNumber(counts[index] ?? start, format);
    });
    return { text, level: current };
  }
}

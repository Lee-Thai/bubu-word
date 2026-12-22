import type { vi } from "../../shared/i18n/vi";

type SetName = keyof typeof vi.symbols.sets;

/** Characters that are hard to type, by topic. Fonts without one borrow it from another. */
export const SYMBOLS: Record<SetName, string> = {
  office: "§¶©®™№†‡•·…–—«»“”‘’",
  currency: "₫€£¥$¢₩฿₽₹",
  math: "±×÷=≠≈≤≥<>²³½¼¾°%‰√∞∑∆∈∩∪π",
  marks: "☐☑☒✓✔✗✘■□▪▫●○◆◇★☆",
  arrows: "←→↑↓↔⇐⇒⇑⇓⇔➔",
  greek: "αβγδεθλμπρστφωΓΔΘΛΣΦΩ",
};

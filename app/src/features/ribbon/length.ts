import { TWIPS_PER_CM } from "../../shared/document/page";

/** Twips as centimetres, the way they are typed here. */
export const toCm = (twips: number) =>
  (twips / TWIPS_PER_CM).toLocaleString("vi-VN", { maximumFractionDigits: 2, useGrouping: false });

/** Null for anything but a length from 0. */
export function fromCm(value: string): number | null {
  const text = value.trim().replace(",", ".");
  const cm = Number(text);
  return text === "" || !Number.isFinite(cm) || cm < 0 ? null : Math.round(cm * TWIPS_PER_CM);
}

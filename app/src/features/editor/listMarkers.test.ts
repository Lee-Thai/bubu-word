import { expect, it } from "vitest";
import type { NumberingDef } from "../../ipc/types";
import { formatNumber, ListCounter } from "./listMarkers";

const level = (format: string, text: string, start = 1) => ({
  format, text, start, indentLeft: 0, indentFirst: 0,
});
const def = (numId: number, abstractId: number, rest: Partial<NumberingDef> = {}) => ({
  numId, abstractId, restart: false, added: false,
  levels: [level("decimal", "Điều %1."), level("decimal", "%1.%2")],
  ...rest,
});

it("formats numbers like Word", () => {
  expect(formatNumber(28, "lowerLetter")).toBe("bb");
  expect(formatNumber(14, "upperRoman")).toBe("XIV");
  expect(formatNumber(3, "decimalZero")).toBe("03");
});

it("counts levels, shares numbers and restarts", () => {
  const counter = new ListCounter([def(1, 7), def(2, 7), def(3, 7, { restart: true })]);
  const next = (id: number, at: number) => counter.next(id, at)?.text;
  expect(next(1, 0)).toBe("Điều 1.");
  expect(next(1, 1)).toBe("1.1");
  expect(next(1, 1)).toBe("1.2");
  expect(next(2, 0)).toBe("Điều 2.");
  expect(next(2, 1)).toBe("2.1");
  expect(next(3, 0)).toBe("Điều 1.");
  expect(next(9, 0)).toBeUndefined();
});

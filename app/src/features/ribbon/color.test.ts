import { expect, it } from "vitest";
import { hexToHsv, hsvToHex, parseHex } from "./color";
import { TEXT_COLORS } from "./palette";

it("converts every palette color there and back", () => {
  for (const color of TEXT_COLORS) expect(hsvToHex(hexToHsv(color))).toBe(color);
});

it("knows the main hues", () => {
  expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe("FF0000");
  expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe("00FF00");
  expect(hsvToHex({ h: 240, s: 1, v: 1 })).toBe("0000FF");
  expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe("FF0000");
});

it("reads typed codes", () => {
  expect(parseHex(" #1a2b3c ")).toBe("1A2B3C");
  expect(parseHex("abc")).toBe("AABBCC");
  expect(parseHex("12345")).toBeNull();
  expect(parseHex("xyzxyz")).toBeNull();
});

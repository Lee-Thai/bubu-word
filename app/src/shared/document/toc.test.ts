import { expect, test } from "vitest";
import { levelsOf, newCode, switchValue, withLevels } from "./toc";

test("reads the levels of a field code", () => {
  expect(levelsOf(' TOC \\o "2-4" \\h ')).toEqual([2, 4]);
  expect(levelsOf(" TOC \\o 1-2 ")).toEqual([1, 2]);
  expect(levelsOf(" TOC \\o \\h ")).toEqual([1, 9]);
  expect(levelsOf(" TOC ")).toEqual([1, 9]);
  expect(switchValue(' TOC \\t "Tên mục,2;Khác,1" \\u', "\\t")).toBe("Tên mục,2;Khác,1");
  expect(switchValue(" TOC \\h", "\\u")).toBeNull();
});

test("changes the levels and keeps the other switches", () => {
  expect(withLevels(newCode(3), 2)).toBe(newCode(2));
  expect(withLevels(' TOC \\o "2-4" \\h \\t "A,1" ', 5)).toBe(' TOC \\o "1-5" \\h \\t "A,1" ');
  expect(withLevels(" TOC \\o \\z ", 1)).toBe(' TOC \\o "1-1" \\z ');
  expect(withLevels(" TOC \\h ", 4)).toBe(' TOC \\o "1-4" \\h ');
});

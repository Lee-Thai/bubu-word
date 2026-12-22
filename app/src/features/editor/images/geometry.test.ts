import { expect, it } from "vitest";
import { MAX_IMAGE, MIN_IMAGE } from "../../../shared/document/images";
import { cropped, fitted, NO_CROP, resized, turnedSize, uncropped } from "./geometry";

const SIZE = { width: 4_000_000, height: 2_000_000 };

it("keeps the proportions at the corners", () => {
  expect(resized(SIZE, "se", 4_000_000, 2_000_000)).toEqual({ width: 8_000_000, height: 4_000_000 });
  expect(resized(SIZE, "nw", 2_000_000, 1_000_000)).toEqual({ width: 2_000_000, height: 1_000_000 });
  const { width, height } = resized(SIZE, "ne", 777_777, 10);
  expect(width / height).toBeCloseTo(2, 4);
});

it("stretches at the sides", () => {
  expect(resized(SIZE, "e", 500_000, 999)).toEqual({ ...SIZE, width: 4_500_000 });
  expect(resized(SIZE, "n", 999, -500_000)).toEqual({ ...SIZE, height: 2_500_000 });
});

it("stays within the limits of Word", () => {
  expect(resized(SIZE, "se", -9e9, -9e9)).toEqual({ width: 2 * MIN_IMAGE, height: MIN_IMAGE });
  expect(resized(SIZE, "se", 9e9, 9e9)).toEqual({ width: MAX_IMAGE, height: MAX_IMAGE / 2 });
  expect(resized(SIZE, "w", 9e9, 0).width).toBe(MIN_IMAGE);
});

it("fits big pictures and leaves small ones alone", () => {
  expect(fitted(SIZE, { width: 2_000_000, height: 9_000_000 })).toEqual({
    width: 2_000_000,
    height: 1_000_000,
  });
  expect(fitted(SIZE, { width: 9_000_000, height: 9_000_000 })).toEqual(SIZE);
});

it("finds the room a turned picture takes", () => {
  const { before, after } = turnedSize({ width: 300, height: 600 }, 90);
  expect(before).toEqual({ width: 600, height: 300 });
  expect(after).toEqual({ width: 300, height: 600 });
  expect(turnedSize({ width: 600, height: 300 }, 180).after).toEqual({ width: 600, height: 300 });
  expect(turnedSize({ width: 100, height: 100 }, -30).after).toEqual({ width: 137, height: 137 });
});

it("cuts off sides and can bring them back", () => {
  const once = cropped(SIZE, NO_CROP, "w", 1_000_000, 0);
  expect(once).toEqual({ ...SIZE, width: 3_000_000, crop: { ...NO_CROP, left: 25_000 } });
  expect(uncropped(once, once.crop)).toEqual(SIZE);
  const both = cropped(once, once.crop, "se", -1_000_000, -500_000);
  expect(both.crop).toEqual({ left: 25_000, top: 0, right: 25_000, bottom: 25_000 });
  expect(both).toMatchObject({ width: 2_000_000, height: 1_500_000 });
  expect(cropped(both, both.crop, "w", -9e9, 0)).toMatchObject({ width: 3_000_000 });
});

it("never crops everything away", () => {
  const { width, crop } = cropped(SIZE, NO_CROP, "e", -9e9, 0);
  expect(width).toBeGreaterThanOrEqual(MIN_IMAGE - 50);
  expect(crop.left + crop.right).toBeLessThan(100_000);
});

it("keeps empty space that the file added around the picture", () => {
  const crop = { ...NO_CROP, left: -10_000 };
  expect(cropped(SIZE, crop, "w", -9e9, 0).crop.left).toBe(-10_000);
});

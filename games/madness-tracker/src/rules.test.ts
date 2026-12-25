import { describe, expect, test } from "vitest";
import { categories, prepareEffect } from "./rules.js";

const boundaries = {
  short: [20, 30, 40, 50, 60, 70, 75, 80, 90, 100],
  long: [10, 20, 30, 40, 45, 55, 65, 75, 85, 90, 95, 100],
  indefinite: [15, 25, 30, 35, 45, 50, 55, 70, 80, 85, 95, 100],
};

describe.each(categories)("%s rules", (category) => {
  test("covers all d100 results with the correct boundaries", () => {
    const results = Array.from({ length: 100 }, (_, i) => prepareEffect(category, i + 1).description);
    const transitions = results.flatMap((text, index) => text !== results[index + 1] ? [index + 1] : []);
    expect(transitions).toEqual(boundaries[category]);
  });

  test("rolls a valid duration and rejects invalid manual values", () => {
    const effect = prepareEffect(category);
    expect(effect.roll).toBeGreaterThanOrEqual(1);
    expect(effect.roll).toBeLessThanOrEqual(100);
    expect(() => prepareEffect(category, 0)).toThrow(RangeError);
    expect(() => prepareEffect(category, 100.5)).toThrow(RangeError);
    if (category === "indefinite") {
      expect(effect.duration).toBeNull();
      expect(() => prepareEffect(category, 100, 10)).toThrow(RangeError);
    } else {
      const step = category === "short" ? 1 : 10;
      expect(effect.duration! / step).toBeGreaterThanOrEqual(1);
      expect(effect.duration! / step).toBeLessThanOrEqual(10);
      expect(effect.duration! % step).toBe(0);
      expect(prepareEffect(category, 100, 10 * step).duration).toBe(10 * step);
      expect(() => prepareEffect(category, 100, 10 * step + 1)).toThrow(RangeError);
      expect(() => prepareEffect(category, 100, 1.5 * step)).toThrow(RangeError);
    }
  });
});

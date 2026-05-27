import { describe, expect, it } from "vitest";
import { diffRgba } from "./imageDiff";

describe("diffRgba", () => {
  it("returns no changes for identical pixels", () => {
    const image = {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255])
    };

    const diff = diffRgba(image, image, 0.1);

    expect(diff.changedPixels).toBe(0);
    expect(diff.diffPercent).toBe(0);
  });

  it("returns changed pixels for different pixels", () => {
    const actual = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255])
    };
    const expected = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255])
    };

    const diff = diffRgba(actual, expected, 0.1);

    expect(diff.changedPixels).toBe(1);
    expect(diff.diffPercent).toBe(0.5);
  });

  it("rejects mismatched dimensions", () => {
    expect(() =>
      diffRgba(
        { width: 1, height: 1, data: new Uint8ClampedArray(4) },
        { width: 2, height: 1, data: new Uint8ClampedArray(8) },
        0.1
      )
    ).toThrow("matching dimensions");
  });
});

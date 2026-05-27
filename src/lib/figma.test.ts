import { describe, expect, it } from "vitest";
import { extractStyleSamples, extractTextNodes, parseFigmaFrameUrl } from "./figma";

describe("parseFigmaFrameUrl", () => {
  it("parses normal file URLs", () => {
    expect(
      parseFigmaFrameUrl("https://www.figma.com/file/abc123/My-File?node-id=1%3A2")
    ).toEqual({
      fileKey: "abc123",
      nodeId: "1:2"
    });
  });

  it("parses design URLs with dash encoded node ids", () => {
    expect(
      parseFigmaFrameUrl("https://www.figma.com/design/fileKey987/Product?node-id=12-345&m=dev")
    ).toEqual({
      fileKey: "fileKey987",
      nodeId: "12:345"
    });
  });

  it("rejects URLs without selected node ids", () => {
    expect(() => parseFigmaFrameUrl("https://www.figma.com/design/fileKey987/Product")).toThrow(
      "node-id"
    );
  });
});

describe("extractStyleSamples", () => {
  it("collects colors, type, radii, and dimensions", () => {
    const samples = extractStyleSamples({
      name: "Frame",
      backgroundColor: { r: 1, g: 1, b: 1, a: 1 },
      absoluteBoundingBox: { width: 390, height: 844 },
      children: [
        {
          name: "Button",
          cornerRadius: 8,
          absoluteBoundingBox: { width: 120, height: 44 },
          fills: [{ type: "SOLID", color: { r: 0, g: 0.4, b: 1 }, visible: true }],
          style: {
            fontFamily: "Inter",
            fontSize: 16,
            fontWeight: 700
          }
        }
      ]
    });

    expect(samples.colors).toContain("#FFFFFF");
    expect(samples.colors).toContain("#0066FF");
    expect(samples.fontFamilies).toContain("Inter");
    expect(samples.fontSizes).toContain(16);
    expect(samples.fontWeights).toContain(700);
    expect(samples.radii).toContain(8);
    expect(samples.dimensions).toEqual(expect.arrayContaining([44, 120, 390, 844]));
  });
});

describe("extractTextNodes", () => {
  it("collects normalized Figma text layers", () => {
    const textNodes = extractTextNodes({
      id: "1:1",
      name: "Frame",
      type: "FRAME",
      children: [
        {
          id: "1:2",
          name: "Headline",
          type: "TEXT",
          characters: "  Schedule   A Neurological Evaluation ",
          absoluteBoundingBox: { x: 10, y: 20, width: 300, height: 40 }
        }
      ]
    });

    expect(textNodes).toEqual([
      {
        id: "1:2",
        name: "Headline",
        text: "Schedule A Neurological Evaluation",
        style: {},
        bounds: { x: 10, y: 20, width: 300, height: 40 }
      }
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { buildReport, buildReportFileName, buildReportHtml } from "./report";
import type { DiffResult, FigmaFrame, PageSnapshot } from "../types";

const figmaFrame: FigmaFrame = {
  figmaUrl: "https://www.figma.com/design/fileKey/Product?node-id=1-2",
  fileKey: "fileKey",
  nodeId: "1:2",
  frameName: "Checkout",
  dimensions: {
    width: 390,
    height: 844
  },
  imageDataUrl: "data:image/png;base64,AAAA",
  textNodes: [],
  styleSamples: {
    colors: ["#FFFFFF"],
    fontFamilies: ["Inter"],
    fontSizes: [16],
    fontWeights: [700],
    radii: [8],
    dimensions: [390, 844]
  }
};

const pageSnapshot: PageSnapshot = {
  url: "https://example.test/checkout",
  title: "Checkout",
  userAgent: "Test",
  viewport: {
    width: 390,
    height: 844,
    devicePixelRatio: 2
  },
  scroll: {
    x: 0,
    y: 120
  },
  capturedAt: "2026-05-27T00:00:00.000Z",
  imageDataUrl: "data:image/png;base64,BBBB"
};

const diffResult: DiffResult = {
  changedPixels: 50,
  totalPixels: 1000,
  diffPercent: 0.05,
  threshold: 0.1,
  width: 780,
  height: 1688,
  imageDataUrl: "data:image/png;base64,CCCC"
};

describe("buildReport", () => {
  it("builds the expected report shape", () => {
    const report = buildReport({
      pageSnapshot,
      figmaFrame,
      alignment: {
        opacity: 0.5,
        scale: 1,
        offsetX: 0,
        offsetY: 8
      },
      diffResult,
      selectedElements: [],
      notes: " CTA spacing needs review. "
    });

    expect(report.version).toBe("1.0");
    expect(report.livePage.url).toBe(pageSnapshot.url);
    expect(report.figma.nodeId).toBe("1:2");
    expect(report.diff).not.toHaveProperty("imageDataUrl");
    expect(report.notes).toBe("CTA spacing needs review.");
  });
});

describe("buildReportHtml", () => {
  it("references bundled image files", () => {
    const report = buildReport({
      pageSnapshot,
      figmaFrame,
      alignment: {
        opacity: 0.5,
        scale: 1,
        offsetX: 0,
        offsetY: 0
      },
      diffResult,
      selectedElements: [],
      notes: ""
    });

    const html = buildReportHtml(report);

    expect(html).toContain('src="figma.png"');
    expect(html).toContain('src="live.png"');
    expect(html).toContain('src="diff.png"');
  });
});

describe("buildReportFileName", () => {
  it("uses the expected zip prefix", () => {
    expect(buildReportFileName(new Date("2026-05-27T01:02:03.004Z"))).toBe(
      "design-qa-report-2026-05-27T01-02-03-004Z.zip"
    );
  });
});

import { describe, expect, it } from "vitest";
import { normalizeCopy, runContentQa, similarityScore } from "./contentQa";
import type { FigmaFrame, PageContentSnapshot } from "../types";

const frame: FigmaFrame = {
  figmaUrl: "https://www.figma.com/design/file/Product?node-id=1-1",
  fileKey: "file",
  nodeId: "1:1",
  frameName: "Care Page",
  dimensions: { width: 1440, height: 900 },
  imageDataUrl: "data:image/png;base64,AAAA",
  styleSamples: {
    colors: [],
    fontFamilies: [],
    fontSizes: [],
    fontWeights: [],
    radii: [],
    dimensions: []
  },
  textNodes: [
    {
      id: "1:2",
      name: "Headline",
      text: "Specialized Neurological Care",
      bounds: { x: 0, y: 0, width: 300, height: 60 }
    },
    {
      id: "1:3",
      name: "CTA",
      text: "Schedule A Neurological Evaluation",
      bounds: { x: 0, y: 80, width: 240, height: 44 }
    },
    {
      id: "1:4",
      name: "Body",
      text: "Experienced neurological therapists",
      bounds: { x: 0, y: 140, width: 280, height: 24 }
    }
  ]
};

const page: PageContentSnapshot = {
  url: "https://example.test",
  title: "Example",
  userAgent: "Test",
  viewport: { width: 1440, height: 900, devicePixelRatio: 1 },
  scroll: { x: 0, y: 0 },
  capturedAt: "2026-05-27T00:00:00.000Z",
  semanticSummary: {
    headings: 1,
    buttons: 1,
    links: 0,
    inputs: 0,
    images: 1,
    imagesMissingAlt: 1
  },
  textItems: [
    {
      id: "page-1",
      selector: "h1",
      tagName: "h1",
      kind: "heading",
      text: "Specialized Neurological Care"
    },
    {
      id: "page-2",
      selector: "button",
      tagName: "button",
      kind: "button",
      text: "Schedule A Neurologic Evaluation"
    },
    {
      id: "page-3",
      selector: "p",
      tagName: "p",
      kind: "text",
      text: "Extra live copy"
    }
  ]
};

describe("runContentQa", () => {
  it("finds exact, changed, missing, and extra page text", () => {
    const result = runContentQa(frame, page);

    expect(result.summary).toEqual({
      expected: 3,
      exact: 1,
      changed: 1,
      missing: 1,
      extra: 1
    });
    expect(result.textChecks.map((check) => check.status)).toEqual([
      "exact",
      "changed",
      "missing"
    ]);
    expect(result.extraPageText[0].text).toBe("Extra live copy");
  });
});

describe("normalizeCopy", () => {
  it("normalizes smart punctuation and whitespace", () => {
    expect(normalizeCopy("Parkinson’s—focused   Therapy")).toBe(
      "parkinson's-focused therapy"
    );
  });
});

describe("similarityScore", () => {
  it("scores similar typo-like strings higher than unrelated strings", () => {
    expect(similarityScore("Schedule evaluation", "Schedule evaluaton")).toBeGreaterThan(
      similarityScore("Schedule evaluation", "Contact us")
    );
  });
});

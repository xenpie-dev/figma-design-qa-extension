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
      style: { fontFamily: "Inter", fontSize: 48, fontWeight: 700, color: "#111111" },
      bounds: { x: 0, y: 0, width: 300, height: 60 }
    },
    {
      id: "1:3",
      name: "CTA",
      text: "Schedule A Neurological Evaluation",
      style: { fontFamily: "Inter", fontSize: 16, fontWeight: 700, color: "#00AFAA" },
      bounds: { x: 0, y: 80, width: 240, height: 44 }
    },
    {
      id: "1:4",
      name: "Body",
      text: "Experienced neurological therapists",
      style: { fontFamily: "Inter", fontSize: 18, fontWeight: 400, color: "#111111" },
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
      text: "Specialized Neurological Care",
      computed: {
        fontFamily: "Inter, sans-serif",
        fontSize: 48,
        fontWeight: 700,
        lineHeight: 56,
        letterSpacing: 0,
        color: "rgb(17, 17, 17)"
      }
    },
    {
      id: "page-2",
      selector: "button",
      tagName: "button",
      kind: "button",
      text: "Schedule A Neurologic Evaluation",
      computed: {
        fontFamily: "Inter, sans-serif",
        fontSize: 14,
        fontWeight: 700,
        lineHeight: 20,
        letterSpacing: 0,
        color: "rgb(0, 175, 170)"
      }
    },
    {
      id: "page-3",
      selector: "p",
      tagName: "p",
      kind: "text",
      text: "Extra live copy",
      computed: {
        fontFamily: "Inter, sans-serif",
        fontSize: 16,
        fontWeight: 400,
        lineHeight: 24,
        letterSpacing: 0,
        color: "rgb(17, 17, 17)"
      }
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
      extra: 1,
      styleIssues: 1
    });
    expect(result.textChecks.map((check) => check.status)).toEqual([
      "exact",
      "changed",
      "missing"
    ]);
    expect(result.extraPageText[0].text).toBe("Extra live copy");
    expect(result.textChecks[1].styleChecks).toEqual([
      {
        property: "fontSize",
        label: "Font size",
        expected: "16px",
        actual: "14px"
      }
    ]);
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

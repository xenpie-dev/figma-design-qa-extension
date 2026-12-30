import { describe, expect, it } from "vitest";
import { buildReport, buildReportFileName, buildReportHtml } from "./report";
import type { ContentQaResult, DiffResult, FigmaFrame, PageSnapshot } from "../types";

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

const contentQa: ContentQaResult = {
  createdAt: "2026-05-27T00:01:00.000Z",
  page: {
    url: "https://example.test/checkout",
    title: "Checkout",
    userAgent: "Test",
    viewport: pageSnapshot.viewport,
    scroll: pageSnapshot.scroll,
    capturedAt: "2026-05-27T00:01:00.000Z",
    textItems: [],
    semanticSummary: {
      headings: 1,
      buttons: 1,
      links: 0,
      inputs: 0,
      images: 0,
      imagesMissingAlt: 0
    }
  },
  summary: { expected: 3, exact: 1, changed: 1, missing: 1, extra: 1, styleIssues: 1 },
  textChecks: [
    {
      id: "1:3",
      expected: figmaText("1:3", "Pay now"),
      status: "changed",
      score: 0.8,
      match: pageText("button", "Pay <b>later</b>", "button.pay"),
      styleChecks: []
    },
    {
      id: "1:4",
      expected: figmaText("1:4", "Order summary"),
      status: "exact",
      score: 1,
      match: pageText("heading", "Order summary", "h1.title"),
      styleChecks: [
        { property: "fontSize", label: "Font size", expected: "32px", actual: "28px" }
      ]
    },
    {
      id: "1:5",
      expected: figmaText("1:5", "Free returns"),
      status: "missing",
      score: 0,
      styleChecks: []
    }
  ],
  extraPageText: [pageText("link", "Terms", "a.terms")]
};

function figmaText(id: string, text: string) {
  return { id, name: text, text, style: {}, bounds: { x: 0, y: 0, width: 10, height: 10 } };
}

function pageText(kind: "button" | "heading" | "link", text: string, selector: string) {
  return {
    id: selector,
    selector,
    tagName: "div",
    kind,
    text,
    computed: { fontFamily: "Inter", color: "rgb(0, 0, 0)" }
  };
}

const reportInput = {
  pageSnapshot,
  figmaFrame,
  alignment: { opacity: 0.5, scale: 1, offsetX: 0, offsetY: 0 },
  diffResult,
  selectedElements: [],
  notes: ""
};

describe("buildReport", () => {
  it("includes the copy and style results when the check was run", () => {
    const report = buildReport({ ...reportInput, contentQa });

    expect(report.contentQa?.pageUrl).toBe("https://example.test/checkout");
    expect(report.contentQa?.summary).toEqual(contentQa.summary);
    expect(report.contentQa?.textChecks).toHaveLength(3);
    expect(report.contentQa?.extraPageText).toHaveLength(1);
  });

  it("leaves the copy results out when the check was not run", () => {
    expect(buildReport({ ...reportInput, contentQa: null })).not.toHaveProperty("contentQa");
  });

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
  it("lists changed copy, missing copy, style differences and extra text", () => {
    const html = buildReportHtml(buildReport({ ...reportInput, contentQa }));

    expect(html).toContain("Changed copy (80% similar)");
    expect(html).toContain("Missing copy");
    expect(html).toContain("Font size: 32px &rarr; 28px");
    expect(html).toContain("link: Terms");
  });

  it("escapes page text in the copy results", () => {
    const html = buildReportHtml(buildReport({ ...reportInput, contentQa }));

    expect(html).toContain("Pay &lt;b&gt;later&lt;/b&gt;");
    expect(html).not.toContain("<b>later</b>");
  });

  it("says so when the copy check was not run", () => {
    expect(buildReportHtml(buildReport(reportInput))).toContain("The copy check was not run.");
  });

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

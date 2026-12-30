import JSZip from "jszip";
import type {
  AlignmentSettings,
  ContentQaResult,
  ContentTextCheck,
  DesignQaReport,
  DiffResult,
  FigmaFrame,
  PageSnapshot,
  SelectedElementSnapshot
} from "../types";

export type ReportInput = {
  pageSnapshot: PageSnapshot;
  figmaFrame: FigmaFrame;
  alignment: AlignmentSettings;
  diffResult: DiffResult;
  contentQa?: ContentQaResult | null;
  selectedElements: SelectedElementSnapshot[];
  notes: string;
};

export type ReportAssets = {
  figmaDataUrl: string;
  liveDataUrl: string;
  diffDataUrl: string;
};

export function buildReport(input: ReportInput): DesignQaReport {
  return {
    version: "1.0",
    createdAt: new Date().toISOString(),
    livePage: {
      url: input.pageSnapshot.url,
      title: input.pageSnapshot.title,
      userAgent: input.pageSnapshot.userAgent,
      viewport: input.pageSnapshot.viewport,
      scroll: input.pageSnapshot.scroll
    },
    figma: {
      url: input.figmaFrame.figmaUrl,
      fileKey: input.figmaFrame.fileKey,
      nodeId: input.figmaFrame.nodeId,
      frameName: input.figmaFrame.frameName,
      dimensions: input.figmaFrame.dimensions,
      styleSamples: input.figmaFrame.styleSamples
    },
    alignment: input.alignment,
    diff: {
      changedPixels: input.diffResult.changedPixels,
      totalPixels: input.diffResult.totalPixels,
      diffPercent: input.diffResult.diffPercent,
      threshold: input.diffResult.threshold,
      width: input.diffResult.width,
      height: input.diffResult.height
    },
    ...(input.contentQa
      ? {
          contentQa: {
            checkedAt: input.contentQa.createdAt,
            pageUrl: input.contentQa.page.url,
            summary: input.contentQa.summary,
            textChecks: input.contentQa.textChecks,
            extraPageText: input.contentQa.extraPageText
          }
        }
      : {}),
    selectedElements: input.selectedElements,
    notes: input.notes.trim()
  };
}

export async function createReportZip(
  report: DesignQaReport,
  assets: ReportAssets
): Promise<Blob> {
  const zip = new JSZip();
  zip.file("index.html", buildReportHtml(report));
  zip.file("report.json", JSON.stringify(report, null, 2));
  zip.file("figma.png", dataUrlToBase64(assets.figmaDataUrl), { base64: true });
  zip.file("live.png", dataUrlToBase64(assets.liveDataUrl), { base64: true });
  zip.file("diff.png", dataUrlToBase64(assets.diffDataUrl), { base64: true });

  return zip.generateAsync({ type: "blob" });
}

export function buildReportHtml(report: DesignQaReport): string {
  const diffPercent = `${(report.diff.diffPercent * 100).toFixed(2)}%`;
  const selectedElements = report.selectedElements
    .map(
      (element) => `
        <tr>
          <td>${escapeHtml(element.selector)}</td>
          <td>${escapeHtml(element.computed.fontSize)} / ${escapeHtml(element.computed.fontWeight)}</td>
          <td>${escapeHtml(element.computed.color)}</td>
          <td>${escapeHtml(element.computed.backgroundColor)}</td>
          <td>${escapeHtml(element.computed.borderRadius)}</td>
        </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Design QA Report</title>
    <style>
      :root {
        color-scheme: light;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #17202a;
        background: #f6f8fb;
      }
      body {
        margin: 0;
        padding: 32px;
      }
      main {
        max-width: 1120px;
        margin: 0 auto;
      }
      h1, h2 {
        margin: 0;
        letter-spacing: 0;
      }
      h1 {
        font-size: 28px;
        line-height: 1.2;
      }
      h2 {
        margin-top: 32px;
        font-size: 18px;
      }
      .summary {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 12px;
        margin-top: 20px;
      }
      .metric {
        border: 1px solid #d8dee9;
        border-radius: 8px;
        background: #ffffff;
        padding: 14px;
      }
      .metric span {
        display: block;
        color: #5b6675;
        font-size: 12px;
      }
      .metric strong {
        display: block;
        margin-top: 6px;
        font-size: 18px;
      }
      .images {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
        gap: 16px;
        margin-top: 16px;
      }
      figure {
        margin: 0;
        border: 1px solid #d8dee9;
        border-radius: 8px;
        background: #ffffff;
        overflow: hidden;
      }
      figcaption {
        padding: 10px 12px;
        border-bottom: 1px solid #d8dee9;
        color: #3c4654;
        font-size: 13px;
        font-weight: 650;
      }
      img {
        display: block;
        width: 100%;
        height: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 14px;
        background: #ffffff;
        border: 1px solid #d8dee9;
        border-radius: 8px;
        overflow: hidden;
      }
      th, td {
        padding: 10px 12px;
        border-bottom: 1px solid #e6eaf0;
        text-align: left;
        vertical-align: top;
        font-size: 13px;
      }
      th {
        color: #526070;
        background: #f0f3f7;
      }
      pre {
        white-space: pre-wrap;
        border: 1px solid #d8dee9;
        border-radius: 8px;
        background: #ffffff;
        padding: 14px;
      }
      a {
        color: #0b5cad;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Design QA Report</h1>
      <p>
        <a href="${escapeAttribute(report.livePage.url)}">${escapeHtml(report.livePage.url)}</a><br />
        <a href="${escapeAttribute(report.figma.url)}">${escapeHtml(report.figma.frameName)}</a>
      </p>
      <section class="summary">
        <div class="metric"><span>Diff</span><strong>${diffPercent}</strong></div>
        <div class="metric"><span>Changed pixels</span><strong>${report.diff.changedPixels.toLocaleString()}</strong></div>
        <div class="metric"><span>Viewport</span><strong>${report.livePage.viewport.width} x ${report.livePage.viewport.height}</strong></div>
        <div class="metric"><span>Threshold</span><strong>${report.diff.threshold}</strong></div>
      </section>
      <h2>Images</h2>
      <section class="images">
        <figure><figcaption>Figma</figcaption><img src="figma.png" alt="Figma frame" /></figure>
        <figure><figcaption>Live</figcaption><img src="live.png" alt="Live page capture" /></figure>
        <figure><figcaption>Diff</figcaption><img src="diff.png" alt="Visual diff" /></figure>
      </section>
      <h2>Copy and Text Styles</h2>
      ${buildContentQaHtml(report.contentQa)}
      <h2>Selected Elements</h2>
      <table>
        <thead>
          <tr>
            <th>Selector</th>
            <th>Type</th>
            <th>Color</th>
            <th>Background</th>
            <th>Radius</th>
          </tr>
        </thead>
        <tbody>
          ${selectedElements || `<tr><td colspan="5">No elements selected.</td></tr>`}
        </tbody>
      </table>
      <h2>Notes</h2>
      <pre>${escapeHtml(report.notes || "No notes.")}</pre>
    </main>
  </body>
</html>`;
}

function buildContentQaHtml(contentQa: DesignQaReport["contentQa"]): string {
  if (!contentQa) {
    return "<p>The copy check was not run.</p>";
  }

  const { summary } = contentQa;
  const rows = contentQa.textChecks
    .filter((check) => check.status !== "exact" || check.styleChecks.length > 0)
    .map(
      (check) => `
        <tr>
          <td>${describeCheck(check)}</td>
          <td>${escapeHtml(check.expected.text)}</td>
          <td>${check.match ? escapeHtml(check.match.text) : "Not found"}</td>
          <td>${check.styleChecks
            .map(
              (style) =>
                `${escapeHtml(style.label)}: ${escapeHtml(style.expected)} &rarr; ${escapeHtml(style.actual)}`
            )
            .join("<br />")}</td>
          <td>${check.match ? escapeHtml(check.match.selector) : ""}</td>
        </tr>`
    )
    .join("");
  const extraText = contentQa.extraPageText
    .map((item) => `<li>${escapeHtml(item.kind)}: ${escapeHtml(item.text)}</li>`)
    .join("");

  return `<p>Checked on ${escapeHtml(contentQa.pageUrl)}</p>
      <section class="summary">
        <div class="metric"><span>Exact</span><strong>${summary.exact} of ${summary.expected}</strong></div>
        <div class="metric"><span>Changed</span><strong>${summary.changed}</strong></div>
        <div class="metric"><span>Missing</span><strong>${summary.missing}</strong></div>
        <div class="metric"><span>Style differences</span><strong>${summary.styleIssues}</strong></div>
      </section>
      <table>
        <thead>
          <tr>
            <th>Result</th>
            <th>Figma</th>
            <th>Page</th>
            <th>Style (Figma &rarr; page)</th>
            <th>Selector</th>
          </tr>
        </thead>
        <tbody>
          ${rows || `<tr><td colspan="5">No copy or style differences found.</td></tr>`}
        </tbody>
      </table>
      ${extraText ? `<h3>On the page but not in Figma</h3>\n      <ul>${extraText}</ul>` : ""}`;
}

function describeCheck(check: ContentTextCheck): string {
  if (check.status === "changed") {
    return `Changed copy (${Math.round(check.score * 100)}% similar)`;
  }

  return check.status === "missing" ? "Missing copy" : "Style difference";
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function buildReportFileName(date = new Date()): string {
  const timestamp = date.toISOString().replace(/[:.]/g, "-");
  return `design-qa-report-${timestamp}.zip`;
}

function dataUrlToBase64(dataUrl: string): string {
  const [, base64] = dataUrl.split(",");
  if (!base64) {
    throw new Error("Invalid data URL.");
  }
  return base64;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

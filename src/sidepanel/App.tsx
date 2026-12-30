import {
  AlignHorizontalSpaceAround,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  Image,
  Loader2,
  MousePointer2,
  RefreshCcw,
  Save,
  SlidersHorizontal,
  TriangleAlert,
  X
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { sendBackgroundRequest, getStoredValues, setStoredValues } from "../lib/extension";
import { runContentQa } from "../lib/contentQa";
import { runVisualDiff } from "../lib/imageDiff";
import {
  buildReport,
  buildReportFileName,
  createReportZip,
  downloadBlob
} from "../lib/report";
import type {
  AlignmentSettings,
  DiffResult,
  FigmaFrame,
  ContentQaResult,
  ContentTextCheck,
  PageContentSnapshot,
  PageSnapshot,
  SelectedElementSnapshot
} from "../types";

const DEFAULT_ALIGNMENT: AlignmentSettings = {
  opacity: 0.45,
  scale: 1,
  offsetX: 0,
  offsetY: 0
};

const DEFAULT_THRESHOLD = 0.1;

type StoredState = {
  figmaToken: string;
  figmaUrl: string;
};

type BusyTask = "figma" | "content" | "capture" | "diff" | "export" | "picker" | null;

export default function App() {
  const [figmaToken, setFigmaToken] = useState("");
  const [figmaUrl, setFigmaUrl] = useState("");
  const [frame, setFrame] = useState<FigmaFrame | null>(null);
  const [contentQa, setContentQa] = useState<ContentQaResult | null>(null);
  const [pageSnapshot, setPageSnapshot] = useState<PageSnapshot | null>(null);
  const [alignment, setAlignment] = useState<AlignmentSettings>(DEFAULT_ALIGNMENT);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
  const [selectedElements, setSelectedElements] = useState<SelectedElementSnapshot[]>([]);
  const [notes, setNotes] = useState("");
  const [overlayEnabled, setOverlayEnabled] = useState(false);
  const [busyTask, setBusyTask] = useState<BusyTask>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    getStoredValues<StoredState>(["figmaToken", "figmaUrl"])
      .then((stored) => {
        setFigmaToken(stored.figmaToken ?? "");
        setFigmaUrl(stored.figmaUrl ?? "");
      })
      .catch(() => {
        setError("Could not load extension settings.");
      });
  }, []);

  useEffect(() => {
    const listener = (message: { type?: string; element?: SelectedElementSnapshot }) => {
      if (message.type === "DESIGN_QA_PICKER_CANCELLED") {
        setNotice("Element picker stopped.");
        setBusyTask(null);
        return;
      }

      if (message.type !== "DESIGN_QA_ELEMENT_SELECTED" || !message.element) {
        return;
      }

      setSelectedElements((current) => [message.element!, ...current]);
      setNotice("Element captured.");
      setBusyTask(null);
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const canCompare = Boolean(frame && pageSnapshot);
  const canExport = Boolean(frame && pageSnapshot && diffResult);
  const diffPercent = diffResult ? `${(diffResult.diffPercent * 100).toFixed(2)}%` : "Not run";

  useEffect(() => {
    if (!overlayEnabled || !frame) {
      return;
    }

    const timeout = window.setTimeout(() => {
      sendBackgroundRequest({
        type: "PAGE_COMMAND",
        command: "DESIGN_QA_SET_OVERLAY",
        payload: {
          imageDataUrl: frame.imageDataUrl,
          frameWidth: frame.dimensions.width,
          alignment
        }
      }).catch((overlayError) => {
        setOverlayEnabled(false);
        setError(overlayError instanceof Error ? overlayError.message : "Could not update overlay.");
      });
    }, 80);

    return () => window.clearTimeout(timeout);
  }, [alignment, frame, overlayEnabled]);

  const statusItems = useMemo(
    () => [
      { label: "Figma", ready: Boolean(frame) },
      { label: "Content", ready: Boolean(contentQa) },
      { label: "Page", ready: Boolean(pageSnapshot) },
      { label: "Diff", ready: Boolean(diffResult) }
    ],
    [contentQa, diffResult, frame, pageSnapshot]
  );

  async function loadFigmaFrame() {
    await runTask("figma", async () => {
      if (!figmaToken.trim()) {
        throw new Error("Add a Figma personal access token.");
      }

      if (!figmaUrl.trim()) {
        throw new Error("Add a Figma frame URL.");
      }

      const loadedFrame = await sendBackgroundRequest<FigmaFrame>({
        type: "FIGMA_FETCH_FRAME",
        token: figmaToken.trim(),
        figmaUrl: figmaUrl.trim()
      });
      setFrame(loadedFrame);
      setContentQa(null);
      setDiffResult(null);
      await setStoredValues({
        figmaToken: figmaToken.trim(),
        figmaUrl: figmaUrl.trim()
      });
      setNotice(`Loaded ${loadedFrame.frameName}.`);
    });
  }

  async function runContentCheck() {
    await runTask("content", async () => {
      if (!frame) {
        throw new Error("Load a Figma frame before running content QA.");
      }

      const pageContent = await sendBackgroundRequest<PageContentSnapshot>({
        type: "PAGE_COMMAND",
        command: "DESIGN_QA_GET_CONTENT_INFO"
      });
      const result = runContentQa(frame, pageContent);

      setContentQa(result);
      setNotice("Content QA complete.");
    });
  }

  async function saveSettings() {
    await runTask(null, async () => {
      await setStoredValues({
        figmaToken: figmaToken.trim(),
        figmaUrl: figmaUrl.trim()
      });
      setNotice("Settings saved.");
    });
  }

  async function capturePage() {
    await runTask("capture", async () => {
      const snapshot = await sendBackgroundRequest<PageSnapshot>({
        type: "CAPTURE_ACTIVE_TAB"
      });
      setPageSnapshot(snapshot);
      setDiffResult(null);
      setNotice("Viewport captured.");
    });
  }

  async function toggleOverlay() {
    if (!frame) {
      setError("Load a Figma frame before enabling the overlay.");
      return;
    }

    if (overlayEnabled) {
      await runTask(null, async () => {
        await sendBackgroundRequest({
          type: "PAGE_COMMAND",
          command: "DESIGN_QA_CLEAR_OVERLAY"
        });
        setOverlayEnabled(false);
      });
      return;
    }

    await runTask(null, async () => {
      await sendBackgroundRequest({
        type: "PAGE_COMMAND",
        command: "DESIGN_QA_SET_OVERLAY",
        payload: {
          imageDataUrl: frame.imageDataUrl,
          frameWidth: frame.dimensions.width,
          alignment
        }
      });
      setOverlayEnabled(true);
      setNotice("Overlay enabled.");
    });
  }

  async function runDiff() {
    await runTask("diff", async () => {
      if (!frame || !pageSnapshot) {
        throw new Error("Load a Figma frame and capture the page first.");
      }

      const result = await runVisualDiff({
        liveDataUrl: pageSnapshot.imageDataUrl,
        figmaDataUrl: frame.imageDataUrl,
        pageSnapshot,
        alignment,
        threshold
      });

      setDiffResult(result);
      setNotice("Visual diff generated.");
    });
  }

  async function startPicker() {
    await runTask("picker", async () => {
      await sendBackgroundRequest({
        type: "PAGE_COMMAND",
        command: "DESIGN_QA_START_PICKER"
      });
      setNotice("Pick an element on the page.");
    });
  }

  async function stopPicker() {
    await runTask(null, async () => {
      await sendBackgroundRequest({
        type: "PAGE_COMMAND",
        command: "DESIGN_QA_STOP_PICKER"
      });
      setBusyTask(null);
      setNotice("Element picker stopped.");
    });
  }

  async function exportReport() {
    await runTask("export", async () => {
      if (!frame || !pageSnapshot || !diffResult) {
        throw new Error("Run a visual diff before exporting.");
      }

      const report = buildReport({
        pageSnapshot,
        figmaFrame: frame,
        alignment,
        diffResult,
        contentQa,
        selectedElements,
        notes
      });
      const zip = await createReportZip(report, {
        figmaDataUrl: frame.imageDataUrl,
        liveDataUrl: pageSnapshot.imageDataUrl,
        diffDataUrl: diffResult.imageDataUrl
      });
      downloadBlob(zip, buildReportFileName());
      setNotice("Report exported.");
    });
  }

  async function runTask(task: BusyTask, action: () => Promise<void>) {
    setError("");
    setNotice("");
    setBusyTask(task);

    try {
      await action();
      if (task !== "picker") {
        setBusyTask(null);
      }
    } catch (taskError) {
      setError(taskError instanceof Error ? taskError.message : "Something went wrong.");
      setBusyTask(null);
    }
  }

  function updateAlignment(key: keyof AlignmentSettings, value: number) {
    setAlignment((current) => ({
      ...current,
      [key]: value
    }));
    setDiffResult(null);
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Developer QA</p>
          <h1>Figma Design QA</h1>
        </div>
        <button className="icon-button" type="button" title="Save settings" onClick={saveSettings}>
          <Save size={18} />
        </button>
      </header>

      <section className="status-strip" aria-label="Run status">
        {statusItems.map((item) => (
          <span className={item.ready ? "status-pill ready" : "status-pill"} key={item.label}>
            {item.ready ? <CheckCircle2 size={14} /> : <span className="status-dot" />}
            {item.label}
          </span>
        ))}
      </section>

      {error ? (
        <div className="alert error" role="alert">
          <TriangleAlert size={16} />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="alert notice" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      ) : null}

      <section className="panel">
        <div className="section-title">
          <Image size={17} />
          <h2>Figma</h2>
        </div>
        <label className="field">
          <span>Personal access token</span>
          <input
            type="password"
            value={figmaToken}
            onChange={(event) => setFigmaToken(event.target.value)}
            placeholder="figd_..."
          />
        </label>
        <label className="field">
          <span>Frame URL</span>
          <input
            type="url"
            value={figmaUrl}
            onChange={(event) => setFigmaUrl(event.target.value)}
            placeholder="https://www.figma.com/design/..."
          />
        </label>
        <button className="primary-button" type="button" onClick={loadFigmaFrame} disabled={busyTask === "figma"}>
          {busyTask === "figma" ? <Loader2 className="spin" size={17} /> : <RefreshCcw size={17} />}
          Load frame
        </button>
        {frame ? <FrameSummary frame={frame} /> : null}
      </section>

      <section className="panel">
        <div className="section-title">
          <ClipboardCheck size={17} />
          <h2>Content QA</h2>
        </div>
        <button className="primary-button" type="button" onClick={runContentCheck} disabled={!frame || busyTask === "content"}>
          {busyTask === "content" ? <Loader2 className="spin" size={17} /> : <ClipboardCheck size={17} />}
          Check copy and elements
        </button>
        {contentQa ? <ContentQaPanel result={contentQa} /> : <div className="empty-list">No content check yet</div>}
      </section>

      <section className="panel">
        <div className="section-title">
          <Camera size={17} />
          <h2>Live Page</h2>
        </div>
        <button className="primary-button" type="button" onClick={capturePage} disabled={busyTask === "capture"}>
          {busyTask === "capture" ? <Loader2 className="spin" size={17} /> : <Camera size={17} />}
          Capture viewport
        </button>
        {pageSnapshot ? <PageSummary snapshot={pageSnapshot} /> : null}
      </section>

      <section className="panel">
        <div className="section-title">
          <SlidersHorizontal size={17} />
          <h2>Compare</h2>
        </div>
        <ComparisonPreview frame={frame} pageSnapshot={pageSnapshot} alignment={alignment} diffResult={diffResult} />
        <div className="control-grid">
          <RangeControl
            label="Opacity"
            min={0}
            max={1}
            step={0.05}
            value={alignment.opacity}
            onChange={(value) => updateAlignment("opacity", value)}
          />
          <RangeControl
            label="Scale"
            min={0.25}
            max={2}
            step={0.01}
            value={alignment.scale}
            onChange={(value) => updateAlignment("scale", value)}
          />
          <NumberControl
            label="X"
            value={alignment.offsetX}
            onChange={(value) => updateAlignment("offsetX", value)}
          />
          <NumberControl
            label="Y"
            value={alignment.offsetY}
            onChange={(value) => updateAlignment("offsetY", value)}
          />
          <RangeControl label="Threshold" min={0} max={1} step={0.01} value={threshold} onChange={setThreshold} />
        </div>
        <div className="button-row">
          <button className="secondary-button" type="button" onClick={toggleOverlay} disabled={!frame}>
            {overlayEnabled ? <EyeOff size={17} /> : <Eye size={17} />}
            {overlayEnabled ? "Hide overlay" : "Show overlay"}
          </button>
          <button className="primary-button" type="button" onClick={runDiff} disabled={!canCompare || busyTask === "diff"}>
            {busyTask === "diff" ? <Loader2 className="spin" size={17} /> : <AlignHorizontalSpaceAround size={17} />}
            Run diff
          </button>
        </div>
        <div className="metric-row">
          <Metric label="Diff" value={diffPercent} />
          <Metric label="Pixels" value={diffResult ? diffResult.changedPixels.toLocaleString() : "0"} />
          <Metric label="Threshold" value={threshold.toFixed(2)} />
        </div>
      </section>

      <section className="panel">
        <div className="section-title">
          <MousePointer2 size={17} />
          <h2>Inspector</h2>
        </div>
        <div className="button-row">
          <button className="secondary-button" type="button" onClick={startPicker} disabled={busyTask === "picker"}>
            {busyTask === "picker" ? <Crosshair size={17} /> : <MousePointer2 size={17} />}
            Pick element
          </button>
          <button className="ghost-button" type="button" onClick={stopPicker} disabled={busyTask !== "picker"}>
            <X size={17} />
            Stop
          </button>
        </div>
        <ElementList
          elements={selectedElements}
          onRemove={(id) => setSelectedElements((items) => items.filter((item) => item.id !== id))}
        />
        {frame ? <StyleSamples frame={frame} /> : null}
      </section>

      <section className="panel">
        <div className="section-title">
          <FileArchive size={17} />
          <h2>Export</h2>
        </div>
        <label className="field">
          <span>Notes</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} />
        </label>
        <button className="primary-button" type="button" onClick={exportReport} disabled={!canExport || busyTask === "export"}>
          {busyTask === "export" ? <Loader2 className="spin" size={17} /> : <Download size={17} />}
          Export HTML + JSON
        </button>
      </section>
    </main>
  );
}

function FrameSummary({ frame }: { frame: FigmaFrame }) {
  return (
    <dl className="summary-list">
      <div>
        <dt>Frame</dt>
        <dd>{frame.frameName}</dd>
      </div>
      <div>
        <dt>Size</dt>
        <dd>
          {frame.dimensions.width} x {frame.dimensions.height}
        </dd>
      </div>
      <div>
        <dt>Text</dt>
        <dd>{frame.textNodes.length} Figma text layers</dd>
      </div>
    </dl>
  );
}

function ContentQaPanel({ result }: { result: ContentQaResult }) {
  const changed = result.textChecks.filter((check) => check.status === "changed");
  const missing = result.textChecks.filter((check) => check.status === "missing");
  const styleIssueChecks = result.textChecks.filter((check) => check.styleChecks.length > 0);
  const reviewCount = changed.length + styleIssueChecks.length + result.extraPageText.length;

  return (
    <div className="content-qa">
      <div className="metric-row">
        <Metric label="Expected" value={String(result.summary.expected)} />
        <Metric label="Style" value={String(result.summary.styleIssues)} />
        <Metric label="Review" value={String(reviewCount)} />
      </div>
      <dl className="summary-list">
        <div>
          <dt>Elements</dt>
          <dd>
            {result.page.semanticSummary.headings} headings, {result.page.semanticSummary.buttons} buttons,{" "}
            {result.page.semanticSummary.links} links, {result.page.semanticSummary.inputs} inputs
          </dd>
        </div>
        <div>
          <dt>Images</dt>
          <dd>
            {result.page.semanticSummary.images} images, {result.page.semanticSummary.imagesMissingAlt} missing alt
          </dd>
        </div>
      </dl>
      {changed.length === 0 && styleIssueChecks.length === 0 ? (
        <div className="content-pass">
          <CheckCircle2 size={16} />
          No changed copy or typography style issues were found.
        </div>
      ) : (
        <div className="qa-list">
          {changed.slice(0, 12).map((check) => (
            <ContentQaItem check={check} key={check.id} />
          ))}
        </div>
      )}
      {styleIssueChecks.length > 0 ? (
        <details className="extra-copy" open>
          <summary>{styleIssueChecks.length} matched text items with style differences</summary>
          <div className="qa-list">
            {styleIssueChecks.slice(0, 16).map((check) => (
              <StyleQaItem check={check} key={check.id} />
            ))}
          </div>
        </details>
      ) : null}
      {missing.length > 0 ? (
        <details className="extra-copy">
          <summary>{missing.length} Figma text items not found on the live page</summary>
          <div className="qa-list">
            {missing.slice(0, 24).map((check) => (
              <ContentQaItem check={check} key={check.id} />
            ))}
          </div>
        </details>
      ) : null}
      {result.extraPageText.length > 0 ? (
        <details className="extra-copy">
          <summary>{result.extraPageText.length} live-page text items not matched to Figma</summary>
          <div className="extra-copy-list">
            {result.extraPageText.slice(0, 24).map((item) => (
              <span className="chip" key={item.id}>
                {item.kind}: {item.text}
              </span>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function ContentQaItem({ check }: { check: ContentTextCheck }) {
  return (
    <article className={`qa-item ${check.status}`}>
      <div className="qa-item-heading">
        <strong>{check.status === "changed" ? "Changed copy" : "Missing copy"}</strong>
        {check.status === "changed" ? <span>{Math.round(check.score * 100)}% similar</span> : null}
      </div>
      <dl>
        <div>
          <dt>Figma</dt>
          <dd>{check.expected.text}</dd>
        </div>
        {check.match ? (
          <>
            <div>
              <dt>Page</dt>
              <dd>{check.match.text}</dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>
                {check.match.kind} · {check.match.selector}
              </dd>
            </div>
          </>
        ) : null}
      </dl>
    </article>
  );
}

function StyleQaItem({ check }: { check: ContentTextCheck }) {
  if (!check.match) {
    return null;
  }

  return (
    <article className="qa-item style">
      <div className="qa-item-heading">
        <strong>Style difference</strong>
        <span>{check.match.kind}</span>
      </div>
      <dl>
        <div>
          <dt>Text</dt>
          <dd>{check.match.text}</dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>{check.match.selector}</dd>
        </div>
      </dl>
      <div className="style-check-list">
        {check.styleChecks.map((styleCheck) => (
          <span className="style-check" key={styleCheck.property}>
            <strong>{styleCheck.label}</strong>
            {styleCheck.expected} {"->"} {styleCheck.actual}
          </span>
        ))}
      </div>
    </article>
  );
}

function PageSummary({ snapshot }: { snapshot: PageSnapshot }) {
  return (
    <dl className="summary-list">
      <div>
        <dt>Page</dt>
        <dd>{snapshot.title || snapshot.url}</dd>
      </div>
      <div>
        <dt>Viewport</dt>
        <dd>
          {snapshot.viewport.width} x {snapshot.viewport.height} @ {snapshot.viewport.devicePixelRatio}x
        </dd>
      </div>
    </dl>
  );
}

function ComparisonPreview({
  frame,
  pageSnapshot,
  alignment,
  diffResult
}: {
  frame: FigmaFrame | null;
  pageSnapshot: PageSnapshot | null;
  alignment: AlignmentSettings;
  diffResult: DiffResult | null;
}) {
  if (!frame && !pageSnapshot) {
    return <div className="preview empty">No capture yet</div>;
  }

  const viewportWidth = pageSnapshot?.viewport.width || frame?.dimensions.width || 1;
  const viewportHeight = pageSnapshot?.viewport.height || frame?.dimensions.height || 1;
  const figmaWidthPercent = frame ? (frame.dimensions.width * alignment.scale * 100) / viewportWidth : 100;
  const figmaLeftPercent = (alignment.offsetX * 100) / viewportWidth;
  const figmaTopPercent = (alignment.offsetY * 100) / viewportHeight;

  return (
    <div className="preview" style={{ aspectRatio: `${viewportWidth} / ${viewportHeight}` }}>
      {pageSnapshot ? <img className="preview-live" src={pageSnapshot.imageDataUrl} alt="" /> : null}
      {frame ? (
        <img
          className="preview-figma"
          src={frame.imageDataUrl}
          alt=""
          style={{
            opacity: alignment.opacity,
            width: `${figmaWidthPercent}%`,
            left: `${figmaLeftPercent}%`,
            top: `${figmaTopPercent}%`
          }}
        />
      ) : null}
      {diffResult ? <img className="preview-diff" src={diffResult.imageDataUrl} alt="" /> : null}
    </div>
  );
}

function RangeControl({
  label,
  min,
  max,
  step,
  value,
  onChange
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="range-control">
      <span>
        {label}
        <strong>{value.toFixed(step < 0.05 ? 2 : 1)}</strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function NumberControl({
  label,
  value,
  onChange
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="number-control">
      <span>{label}</span>
      <input type="number" value={value} step={1} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ElementList({
  elements,
  onRemove
}: {
  elements: SelectedElementSnapshot[];
  onRemove: (id: string) => void;
}) {
  if (elements.length === 0) {
    return <div className="empty-list">No selected elements</div>;
  }

  return (
    <div className="element-list">
      {elements.map((element) => (
        <article className="element-item" key={element.id}>
          <div className="element-heading">
            <div>
              <strong>{element.selector}</strong>
              <span>{element.tagName}</span>
            </div>
            <button className="icon-button small" type="button" title="Remove element" onClick={() => onRemove(element.id)}>
              <X size={15} />
            </button>
          </div>
          {element.textPreview ? <p>{element.textPreview}</p> : null}
          <dl className="css-grid">
            <div>
              <dt>Font</dt>
              <dd>
                {element.computed.fontSize} / {element.computed.fontWeight}
              </dd>
            </div>
            <div>
              <dt>Color</dt>
              <dd>{element.computed.color}</dd>
            </div>
            <div>
              <dt>Padding</dt>
              <dd>{element.computed.padding}</dd>
            </div>
            <div>
              <dt>Radius</dt>
              <dd>{element.computed.borderRadius}</dd>
            </div>
          </dl>
        </article>
      ))}
    </div>
  );
}

function StyleSamples({ frame }: { frame: FigmaFrame }) {
  const samples = frame.styleSamples;

  return (
    <div className="samples">
      <h3>Figma samples</h3>
      <SampleRow label="Colors">
        {samples.colors.map((color) => (
          <span className="color-chip" key={color}>
            <i style={{ background: color }} />
            {color}
          </span>
        ))}
      </SampleRow>
      <SampleRow label="Type">
        {[...samples.fontSizes.map((size) => `${size}px`), ...samples.fontWeights.map((weight) => String(weight))]
          .slice(0, 16)
          .map((value) => (
            <span className="chip" key={value}>
              {value}
            </span>
          ))}
      </SampleRow>
      <SampleRow label="Radius">
        {samples.radii.map((radius) => (
          <span className="chip" key={radius}>
            {radius}px
          </span>
        ))}
      </SampleRow>
    </div>
  );
}

function SampleRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sample-row">
      <span>{label}</span>
      <div>{children}</div>
    </div>
  );
}

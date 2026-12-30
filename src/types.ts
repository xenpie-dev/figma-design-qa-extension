export type AlignmentSettings = {
  opacity: number;
  scale: number;
  offsetX: number;
  offsetY: number;
};

export type ViewportInfo = {
  width: number;
  height: number;
  devicePixelRatio: number;
};

export type PageSnapshot = {
  url: string;
  title: string;
  userAgent: string;
  viewport: ViewportInfo;
  scroll: {
    x: number;
    y: number;
  };
  capturedAt: string;
  imageDataUrl: string;
};

export type FigmaFrame = {
  figmaUrl: string;
  fileKey: string;
  nodeId: string;
  frameName: string;
  dimensions: {
    width: number;
    height: number;
  };
  imageUrl?: string;
  imageDataUrl: string;
  styleSamples: FigmaStyleSamples;
  textNodes: FigmaTextNode[];
};

export type FigmaTextNode = {
  id: string;
  name: string;
  text: string;
  style: FigmaTextStyle;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

export type FigmaTextStyle = {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: number;
  letterSpacing?: number;
  color?: string;
};

export type FigmaStyleSamples = {
  colors: string[];
  fontFamilies: string[];
  fontSizes: number[];
  fontWeights: number[];
  radii: number[];
  dimensions: number[];
};

export type DiffResult = {
  changedPixels: number;
  totalPixels: number;
  diffPercent: number;
  threshold: number;
  width: number;
  height: number;
  imageDataUrl: string;
};

export type SelectedElementSnapshot = {
  id: string;
  capturedAt: string;
  selector: string;
  tagName: string;
  textPreview: string;
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  computed: {
    display: string;
    position: string;
    width: string;
    height: string;
    margin: string;
    padding: string;
    gap: string;
    color: string;
    backgroundColor: string;
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    lineHeight: string;
    letterSpacing: string;
    border: string;
    borderRadius: string;
    justifyContent: string;
    alignItems: string;
  };
};

export type PageContentSnapshot = PageInfoResponse & {
  capturedAt: string;
  textItems: PageTextItem[];
  semanticSummary: {
    headings: number;
    buttons: number;
    links: number;
    inputs: number;
    images: number;
    imagesMissingAlt: number;
  };
};

export type PageTextItem = {
  id: string;
  selector: string;
  tagName: string;
  kind: "heading" | "button" | "link" | "input" | "image" | "text";
  text: string;
  computed: PageTextStyle;
  href?: string;
};

export type PageTextStyle = {
  fontFamily: string;
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: number;
  letterSpacing?: number;
  color: string;
};

export type ContentQaResult = {
  createdAt: string;
  page: PageContentSnapshot;
  summary: {
    expected: number;
    exact: number;
    changed: number;
    missing: number;
    extra: number;
    styleIssues: number;
  };
  textChecks: ContentTextCheck[];
  extraPageText: PageTextItem[];
};

export type ContentTextCheck = {
  id: string;
  expected: FigmaTextNode;
  status: "exact" | "changed" | "missing";
  score: number;
  match?: PageTextItem;
  styleChecks: StyleCheck[];
};

export type StyleCheck = {
  property: "fontFamily" | "fontSize" | "fontWeight" | "lineHeight" | "letterSpacing" | "color";
  label: string;
  expected: string;
  actual: string;
};

export type DesignQaReport = {
  version: "1.0";
  createdAt: string;
  livePage: {
    url: string;
    title: string;
    userAgent: string;
    viewport: ViewportInfo;
    scroll: {
      x: number;
      y: number;
    };
  };
  figma: {
    url: string;
    fileKey: string;
    nodeId: string;
    frameName: string;
    dimensions: {
      width: number;
      height: number;
    };
    styleSamples: FigmaStyleSamples;
  };
  alignment: AlignmentSettings;
  diff: Omit<DiffResult, "imageDataUrl">;
  contentQa?: {
    checkedAt: string;
    pageUrl: string;
    summary: ContentQaResult["summary"];
    textChecks: ContentTextCheck[];
    extraPageText: PageTextItem[];
  };
  selectedElements: SelectedElementSnapshot[];
  notes: string;
};

export type BackgroundRequest =
  | {
      type: "FIGMA_FETCH_FRAME";
      token: string;
      figmaUrl: string;
    }
  | {
      type: "CAPTURE_ACTIVE_TAB";
    }
  | {
      type: "PAGE_COMMAND";
      command: ContentScriptCommand;
      payload?: unknown;
    };

export type BackgroundResponse<T> =
  | {
      ok: true;
      data: T;
    }
  | {
      ok: false;
      error: string;
    };

export type ContentScriptCommand =
  | "DESIGN_QA_PING"
  | "DESIGN_QA_GET_PAGE_INFO"
  | "DESIGN_QA_GET_CONTENT_INFO"
  | "DESIGN_QA_SET_OVERLAY"
  | "DESIGN_QA_CLEAR_OVERLAY"
  | "DESIGN_QA_SET_CAPTURE_MODE"
  | "DESIGN_QA_START_PICKER"
  | "DESIGN_QA_STOP_PICKER";

export type PageInfoResponse = {
  url: string;
  title: string;
  userAgent: string;
  viewport: ViewportInfo;
  scroll: {
    x: number;
    y: number;
  };
};

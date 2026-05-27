import type { FigmaFrame, FigmaStyleSamples, FigmaTextNode, FigmaTextStyle } from "../types";

type FigmaNodeResponse = {
  nodes?: Record<
    string,
    {
      document?: FigmaNode;
    }
  >;
};

type FigmaImagesResponse = {
  images?: Record<string, string | null>;
  err?: string | null;
};

type FigmaNode = {
  id?: string;
  name?: string;
  type?: string;
  absoluteBoundingBox?: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  };
  fills?: FigmaPaint[];
  backgroundColor?: FigmaColor;
  style?: {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: number;
    lineHeightPx?: number;
    letterSpacing?: number;
  };
  characters?: string;
  cornerRadius?: number;
  rectangleCornerRadii?: number[];
  children?: FigmaNode[];
};

type FigmaPaint = {
  type?: string;
  visible?: boolean;
  color?: FigmaColor;
  opacity?: number;
};

type FigmaColor = {
  r: number;
  g: number;
  b: number;
  a?: number;
};

export type ParsedFigmaUrl = {
  fileKey: string;
  nodeId: string;
};

const EMPTY_STYLE_SAMPLES: FigmaStyleSamples = {
  colors: [],
  fontFamilies: [],
  fontSizes: [],
  fontWeights: [],
  radii: [],
  dimensions: []
};

export function parseFigmaFrameUrl(input: string): ParsedFigmaUrl {
  let url: URL;

  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("Enter a valid Figma frame URL.");
  }

  if (!url.hostname.endsWith("figma.com")) {
    throw new Error("URL must be from figma.com.");
  }

  const parts = url.pathname.split("/").filter(Boolean);
  const fileSegmentIndex = parts.findIndex((part) =>
    ["file", "design", "proto"].includes(part)
  );

  const fileKey = parts[fileSegmentIndex + 1];
  const rawNodeId = url.searchParams.get("node-id") ?? url.searchParams.get("node_id");

  if (fileSegmentIndex === -1 || !fileKey) {
    throw new Error("Figma file key was not found in the URL.");
  }

  if (!rawNodeId) {
    throw new Error("Figma URL must include a selected frame node-id.");
  }

  return {
    fileKey,
    nodeId: normalizeNodeId(rawNodeId)
  };
}

export async function fetchFigmaFrame(
  figmaUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<FigmaFrame> {
  const parsed = parseFigmaFrameUrl(figmaUrl);
  const headers = {
    "X-Figma-Token": token
  };

  const nodeUrl = `https://api.figma.com/v1/files/${parsed.fileKey}/nodes?ids=${encodeURIComponent(parsed.nodeId)}`;
  const nodeResponse = await fetchJson<FigmaNodeResponse>(fetchImpl, nodeUrl, headers);
  const node = nodeResponse.nodes?.[parsed.nodeId]?.document;

  if (!node) {
    throw new Error("Selected Figma node was not found.");
  }

  const imageUrl = `https://api.figma.com/v1/images/${parsed.fileKey}?ids=${encodeURIComponent(parsed.nodeId)}&format=png&scale=1`;
  const imagesResponse = await fetchJson<FigmaImagesResponse>(fetchImpl, imageUrl, headers);
  const renderedImageUrl = imagesResponse.images?.[parsed.nodeId];

  if (!renderedImageUrl) {
    throw new Error(imagesResponse.err ?? "Figma did not return a rendered frame image.");
  }

  const imageDataUrl = await fetchImageDataUrl(fetchImpl, renderedImageUrl);

  return {
    figmaUrl,
    fileKey: parsed.fileKey,
    nodeId: parsed.nodeId,
    frameName: node.name ?? "Selected frame",
    dimensions: {
      width: Math.round(node.absoluteBoundingBox?.width ?? 0),
      height: Math.round(node.absoluteBoundingBox?.height ?? 0)
    },
    imageUrl: renderedImageUrl,
    imageDataUrl,
    styleSamples: extractStyleSamples(node),
    textNodes: extractTextNodes(node)
  };
}

export function extractTextNodes(node: FigmaNode | undefined): FigmaTextNode[] {
  if (!node) {
    return [];
  }

  const textNodes: FigmaTextNode[] = [];

  walkNode(node, (current) => {
    const text = normalizeText(current.characters ?? "");

    if (current.type !== "TEXT" || !text) {
      return;
    }

    textNodes.push({
      id: current.id ?? cryptoRandomId(),
      name: current.name ?? "Text",
      text,
      style: extractTextStyle(current),
      bounds: {
        x: roundNumber(current.absoluteBoundingBox?.x ?? 0),
        y: roundNumber(current.absoluteBoundingBox?.y ?? 0),
        width: roundNumber(current.absoluteBoundingBox?.width ?? 0),
        height: roundNumber(current.absoluteBoundingBox?.height ?? 0)
      }
    });
  });

  return textNodes;
}

function extractTextStyle(node: FigmaNode): FigmaTextStyle {
  const solidFill = node.fills?.find(
    (fill) => fill.visible !== false && fill.type === "SOLID" && fill.color
  );

  return {
    fontFamily: node.style?.fontFamily,
    fontSize:
      typeof node.style?.fontSize === "number" ? roundNumber(node.style.fontSize) : undefined,
    fontWeight:
      typeof node.style?.fontWeight === "number" ? roundNumber(node.style.fontWeight) : undefined,
    lineHeight:
      typeof node.style?.lineHeightPx === "number" ? roundNumber(node.style.lineHeightPx) : undefined,
    letterSpacing:
      typeof node.style?.letterSpacing === "number" ? roundNumber(node.style.letterSpacing) : undefined,
    color: solidFill?.color ? colorToCss(solidFill.color, solidFill.opacity) : undefined
  };
}

export function extractStyleSamples(node: FigmaNode | undefined): FigmaStyleSamples {
  if (!node) {
    return EMPTY_STYLE_SAMPLES;
  }

  const colors = new Set<string>();
  const fontFamilies = new Set<string>();
  const fontSizes = new Set<number>();
  const fontWeights = new Set<number>();
  const radii = new Set<number>();
  const dimensions = new Set<number>();

  walkNode(node, (current) => {
    current.fills
      ?.filter((fill) => fill.visible !== false && fill.type === "SOLID" && fill.color)
      .forEach((fill) => colors.add(colorToCss(fill.color!, fill.opacity)));

    if (current.backgroundColor) {
      colors.add(colorToCss(current.backgroundColor));
    }

    if (current.style?.fontFamily) {
      fontFamilies.add(current.style.fontFamily);
    }

    if (typeof current.style?.fontSize === "number") {
      fontSizes.add(roundNumber(current.style.fontSize));
    }

    if (typeof current.style?.fontWeight === "number") {
      fontWeights.add(roundNumber(current.style.fontWeight));
    }

    if (typeof current.cornerRadius === "number") {
      radii.add(roundNumber(current.cornerRadius));
    }

    current.rectangleCornerRadii
      ?.filter((radius) => typeof radius === "number")
      .forEach((radius) => radii.add(roundNumber(radius)));

    if (typeof current.absoluteBoundingBox?.width === "number") {
      dimensions.add(roundNumber(current.absoluteBoundingBox.width));
    }

    if (typeof current.absoluteBoundingBox?.height === "number") {
      dimensions.add(roundNumber(current.absoluteBoundingBox.height));
    }
  });

  return {
    colors: limit([...colors].sort(), 24),
    fontFamilies: limit([...fontFamilies].sort(), 12),
    fontSizes: limitNumeric(fontSizes, 16),
    fontWeights: limitNumeric(fontWeights, 12),
    radii: limitNumeric(radii, 16),
    dimensions: limitNumeric(dimensions, 24)
  };
}

function normalizeNodeId(rawNodeId: string): string {
  const decoded = decodeURIComponent(rawNodeId);
  return decoded.includes(":") ? decoded : decoded.replace(/-/g, ":");
}

async function fetchJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>
): Promise<T> {
  const response = await fetchImpl(url, { headers });

  if (!response.ok) {
    throw new Error(`Figma API request failed with ${response.status}.`);
  }

  return (await response.json()) as T;
}

async function fetchImageDataUrl(fetchImpl: typeof fetch, url: string): Promise<string> {
  const response = await fetchImpl(url);

  if (!response.ok) {
    throw new Error(`Figma image download failed with ${response.status}.`);
  }

  const blob = await response.blob();
  const base64 = arrayBufferToBase64(await blob.arrayBuffer());
  return `data:${blob.type || "image/png"};base64,${base64}`;
}

function walkNode(node: FigmaNode, visitor: (node: FigmaNode) => void): void {
  visitor(node);
  node.children?.forEach((child) => walkNode(child, visitor));
}

function colorToCss(color: FigmaColor, opacity = color.a ?? 1): string {
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  const alpha = roundNumber(opacity);

  if (alpha < 1) {
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function toHex(value: number): string {
  return value.toString(16).padStart(2, "0");
}

function limit<T>(items: T[], max: number): T[] {
  return items.slice(0, max);
}

function limitNumeric(items: Set<number>, max: number): number[] {
  return [...items].sort((a, b) => a - b).slice(0, max);
}

function roundNumber(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cryptoRandomId(): string {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return Math.random().toString(36).slice(2);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

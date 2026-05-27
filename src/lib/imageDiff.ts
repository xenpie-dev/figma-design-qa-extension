import pixelmatch from "pixelmatch";
import type { AlignmentSettings, DiffResult, PageSnapshot } from "../types";

export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type VisualDiffInput = {
  liveDataUrl: string;
  figmaDataUrl: string;
  pageSnapshot: PageSnapshot;
  alignment: AlignmentSettings;
  threshold: number;
};

export async function runVisualDiff(input: VisualDiffInput): Promise<DiffResult> {
  const liveImage = await loadImage(input.liveDataUrl);
  const figmaImage = await loadImage(input.figmaDataUrl);

  const width = liveImage.naturalWidth;
  const height = liveImage.naturalHeight;
  const screenshotScale = width / input.pageSnapshot.viewport.width;

  const liveCanvas = createCanvas(width, height);
  const liveContext = getContext(liveCanvas);
  liveContext.drawImage(liveImage, 0, 0, width, height);

  const expectedCanvas = createCanvas(width, height);
  const expectedContext = getContext(expectedCanvas);
  expectedContext.fillStyle = "#ffffff";
  expectedContext.fillRect(0, 0, width, height);
  expectedContext.drawImage(
    figmaImage,
    input.alignment.offsetX * screenshotScale,
    input.alignment.offsetY * screenshotScale,
    figmaImage.naturalWidth * input.alignment.scale * screenshotScale,
    figmaImage.naturalHeight * input.alignment.scale * screenshotScale
  );

  const liveData = liveContext.getImageData(0, 0, width, height);
  const expectedData = expectedContext.getImageData(0, 0, width, height);
  const diff = diffRgba(
    {
      width,
      height,
      data: liveData.data
    },
    {
      width,
      height,
      data: expectedData.data
    },
    input.threshold
  );

  const diffCanvas = createCanvas(width, height);
  getContext(diffCanvas).putImageData(new ImageData(diff.data, width, height), 0, 0);

  return {
    changedPixels: diff.changedPixels,
    totalPixels: diff.totalPixels,
    diffPercent: diff.diffPercent,
    threshold: input.threshold,
    width,
    height,
    imageDataUrl: diffCanvas.toDataURL("image/png")
  };
}

export function diffRgba(actual: RgbaImage, expected: RgbaImage, threshold: number) {
  if (actual.width !== expected.width || actual.height !== expected.height) {
    throw new Error("Images must have matching dimensions before diffing.");
  }

  const output = new Uint8ClampedArray(actual.width * actual.height * 4);
  const changedPixels = pixelmatch(
    actual.data,
    expected.data,
    output,
    actual.width,
    actual.height,
    {
      threshold,
      includeAA: true
    }
  );
  const totalPixels = actual.width * actual.height;

  return {
    data: output,
    changedPixels,
    totalPixels,
    diffPercent: totalPixels === 0 ? 0 : changedPixels / totalPixels
  };
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load image for visual diff."));
    image.src = dataUrl;
  });
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function getContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });

  if (!context) {
    throw new Error("Canvas rendering context is unavailable.");
  }

  return context;
}

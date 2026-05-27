import type {
  ContentQaResult,
  ContentTextCheck,
  FigmaFrame,
  FigmaTextNode,
  PageContentSnapshot,
  PageTextItem,
  StyleCheck
} from "../types";

const MIN_TEXT_LENGTH = 2;
const CHANGED_THRESHOLD = 0.72;

export function runContentQa(
  frame: FigmaFrame,
  page: PageContentSnapshot
): ContentQaResult {
  const expectedText = dedupeFigmaText(frame.textNodes).filter(
    (node) => normalizeCopy(node.text).length >= MIN_TEXT_LENGTH
  );
  const pageText = dedupePageText(page.textItems).filter(
    (item) => normalizeCopy(item.text).length >= MIN_TEXT_LENGTH
  );
  const usedPageItemIds = new Set<string>();
  const textChecks = expectedText.map((expected) =>
    matchExpectedText(expected, pageText, usedPageItemIds)
  );
  const extraPageText = pageText.filter((item) => !usedPageItemIds.has(item.id)).slice(0, 80);
  const exact = textChecks.filter((check) => check.status === "exact").length;
  const changed = textChecks.filter((check) => check.status === "changed").length;
  const missing = textChecks.filter((check) => check.status === "missing").length;
  const styleIssues = textChecks.reduce((total, check) => total + check.styleChecks.length, 0);

  return {
    createdAt: new Date().toISOString(),
    page,
    summary: {
      expected: textChecks.length,
      exact,
      changed,
      missing,
      extra: extraPageText.length,
      styleIssues
    },
    textChecks,
    extraPageText
  };
}

export function normalizeCopy(value: string): string {
  return value
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function similarityScore(a: string, b: string): number {
  const left = normalizeCopy(a);
  const right = normalizeCopy(b);

  if (!left && !right) {
    return 1;
  }

  if (!left || !right) {
    return 0;
  }

  if (left === right) {
    return 1;
  }

  const distance = levenshteinDistance(left, right);
  const longest = Math.max(left.length, right.length);
  return longest === 0 ? 1 : 1 - distance / longest;
}

function matchExpectedText(
  expected: FigmaTextNode,
  pageText: PageTextItem[],
  usedPageItemIds: Set<string>
): ContentTextCheck {
  const expectedNormalized = normalizeCopy(expected.text);
  const exactMatch = pageText.find(
    (item) => !usedPageItemIds.has(item.id) && normalizeCopy(item.text) === expectedNormalized
  );

  if (exactMatch) {
    usedPageItemIds.add(exactMatch.id);
    return {
      id: expected.id,
      expected,
      status: "exact",
      score: 1,
      match: exactMatch,
      styleChecks: compareTextStyles(expected, exactMatch)
    };
  }

  const bestMatch = pageText
    .filter((item) => !usedPageItemIds.has(item.id))
    .map((item) => ({
      item,
      score: similarityScore(expected.text, item.text)
    }))
    .sort((a, b) => b.score - a.score)[0];

  if (bestMatch && bestMatch.score >= CHANGED_THRESHOLD) {
    usedPageItemIds.add(bestMatch.item.id);
    return {
      id: expected.id,
      expected,
      status: "changed",
      score: roundScore(bestMatch.score),
      match: bestMatch.item,
      styleChecks: compareTextStyles(expected, bestMatch.item)
    };
  }

  return {
    id: expected.id,
    expected,
    status: "missing",
    score: 0,
    styleChecks: []
  };
}

export function compareTextStyles(
  expected: FigmaTextNode,
  actual: PageTextItem
): StyleCheck[] {
  const checks: StyleCheck[] = [];
  const expectedStyle = expected.style;
  const actualStyle = actual.computed;

  if (
    expectedStyle.fontFamily &&
    actualStyle.fontFamily &&
    !fontFamiliesMatch(expectedStyle.fontFamily, actualStyle.fontFamily)
  ) {
    checks.push({
      property: "fontFamily",
      label: "Font family",
      expected: expectedStyle.fontFamily,
      actual: actualStyle.fontFamily
    });
  }

  addNumericStyleCheck(checks, "fontSize", "Font size", expectedStyle.fontSize, actualStyle.fontSize, 1, "px");
  addNumericStyleCheck(
    checks,
    "fontWeight",
    "Font weight",
    expectedStyle.fontWeight,
    actualStyle.fontWeight,
    50,
    ""
  );
  addNumericStyleCheck(
    checks,
    "lineHeight",
    "Line height",
    expectedStyle.lineHeight,
    actualStyle.lineHeight,
    2,
    "px"
  );
  addNumericStyleCheck(
    checks,
    "letterSpacing",
    "Letter spacing",
    expectedStyle.letterSpacing,
    actualStyle.letterSpacing,
    0.5,
    "px"
  );

  const expectedColor = normalizeColor(expectedStyle.color);
  const actualColor = normalizeColor(actualStyle.color);

  if (expectedColor && actualColor && expectedColor !== actualColor) {
    checks.push({
      property: "color",
      label: "Text color",
      expected: expectedColor,
      actual: actualColor
    });
  }

  return checks;
}

function dedupeFigmaText(items: FigmaTextNode[]): FigmaTextNode[] {
  const seen = new Set<string>();
  const result: FigmaTextNode[] = [];

  for (const item of items) {
    const key = normalizeCopy(item.text);

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(item);
  }

  return result;
}

function dedupePageText(items: PageTextItem[]): PageTextItem[] {
  const seen = new Set<string>();
  const result: PageTextItem[] = [];

  for (const item of items) {
    const key = `${item.kind}:${normalizeCopy(item.text)}`;

    if (!normalizeCopy(item.text) || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(item);
  }

  return result;
}

function levenshteinDistance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  const current = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;

    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost
      );
    }

    for (let j = 0; j <= b.length; j += 1) {
      previous[j] = current[j];
    }
  }

  return previous[b.length];
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}

function addNumericStyleCheck(
  checks: StyleCheck[],
  property: StyleCheck["property"],
  label: string,
  expected: number | undefined,
  actual: number | undefined,
  tolerance: number,
  unit: string
): void {
  if (typeof expected !== "number" || typeof actual !== "number") {
    return;
  }

  if (Math.abs(expected - actual) > tolerance) {
    checks.push({
      property,
      label,
      expected: `${expected}${unit}`,
      actual: `${actual}${unit}`
    });
  }
}

function fontFamiliesMatch(expected: string, actual: string): boolean {
  const expectedPrimary = normalizeFontFamily(expected).split(",")[0] ?? "";
  const actualFamilies = normalizeFontFamily(actual).split(",");

  return actualFamilies.some((family) => family === expectedPrimary);
}

function normalizeFontFamily(value: string): string {
  return value
    .split(",")
    .map((family) => family.trim().replace(/^["']|["']$/g, "").toLowerCase())
    .join(",");
}

function normalizeColor(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  if (value.startsWith("#")) {
    return value.toUpperCase();
  }

  const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/i);

  if (!match) {
    return value;
  }

  const [, red, green, blue, alpha] = match;

  if (alpha && Number(alpha) < 1) {
    return `rgba(${red}, ${green}, ${blue}, ${Number(alpha)})`;
  }

  return `#${toHex(Number(red))}${toHex(Number(green))}${toHex(Number(blue))}`.toUpperCase();
}

function toHex(value: number): string {
  return Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0");
}

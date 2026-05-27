import type {
  ContentQaResult,
  ContentTextCheck,
  FigmaFrame,
  FigmaTextNode,
  PageContentSnapshot,
  PageTextItem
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

  return {
    createdAt: new Date().toISOString(),
    page,
    summary: {
      expected: textChecks.length,
      exact,
      changed,
      missing,
      extra: extraPageText.length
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
      match: exactMatch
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
      match: bestMatch.item
    };
  }

  return {
    id: expected.id,
    expected,
    status: "missing",
    score: 0
  };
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

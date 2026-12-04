export interface PhraseRange {
  start: number;
  end: number;
}

interface CanonicalText {
  norm: string;
  map: number[];
}

const WHITESPACE_RE = /\s/;
const WORD_CHAR_RE = /[a-z0-9]/i;

function isWordChar(ch: string): boolean {
  return WORD_CHAR_RE.test(ch);
}

/**
 * Builds a punctuation/whitespace-insensitive version of `text` while keeping
 * a map from each normalized character back to its index in the original
 * string. This lets us match phrases the way a human reads them (ignoring
 * smart quotes, dashes, commas, extra spaces, etc.) and still slice the
 * original text for rendering.
 */
function buildCanonical(text: string): CanonicalText {
  const chars: string[] = [];
  const map: number[] = [];
  let pendingSpace = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (WHITESPACE_RE.test(ch) || !isWordChar(ch)) {
      if (chars.length > 0) {
        pendingSpace = true;
      }
      continue;
    }
    if (pendingSpace) {
      chars.push(' ');
      map.push(i);
      pendingSpace = false;
    }
    chars.push(ch.toLowerCase());
    map.push(i);
  }

  return {norm: chars.join(''), map};
}

export function canonicalizeText(text: string): string {
  return buildCanonical(text).norm;
}

/**
 * Normalizes and deduplicates multi-phrase trigger lists stored either as an array
 * or a JSON-encoded string, falling back to single `linkedPhrase` when absent.
 */
export function normalizeLinkedPhrases(
  rawPhrases?: unknown,
  fallbackSingle?: unknown,
): string[] {
  let items: unknown = rawPhrases;
  if (typeof rawPhrases === 'string') {
    const trimmed = rawPhrases.trim();
    if (!trimmed) {
      items = [];
    } else if (trimmed.startsWith('[')) {
      try {
        items = JSON.parse(trimmed);
      } catch {
        items = [trimmed];
      }
    } else {
      items = [trimmed];
    }
  }

  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(items)) {
    for (const entry of items) {
      if (typeof entry !== 'string') {
        continue;
      }
      const clean = entry.replace(/\s+/g, ' ').trim();
      if (!clean) {
        continue;
      }
      const key = clean.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      out.push(clean);
    }
  }

  if (out.length === 0 && typeof fallbackSingle === 'string') {
    const clean = fallbackSingle.replace(/\s+/g, ' ').trim();
    if (clean) {
      out.push(clean);
    }
  }
  return out;
}

export function getImageLinkedPhrases(
  img?: {linkedPhrase?: string; linkedPhrases?: unknown} | null,
): string[] {
  if (!img) {
    return [];
  }
  return normalizeLinkedPhrases(img.linkedPhrases, img.linkedPhrase);
}

/**
 * Finds `phrase` inside `haystack` ignoring case, punctuation and whitespace
 * differences. Returns the range in `haystack` coordinates, extended over
 * trailing punctuation/whitespace so the visual highlight covers the whole
 * phrase naturally.
 */
export function findPhraseRange(
  haystack: string,
  phrase: string,
): PhraseRange | null {
  const cleanPhrase = (phrase || '').trim();
  if (!haystack || !cleanPhrase) {
    return null;
  }

  const hay = buildCanonical(haystack);
  const needle = buildCanonical(cleanPhrase);
  if (!needle.norm) {
    return null;
  }

  const SENTENCE_DELIM_RE = /[.!?\r\n]/;
  const hasWordBeforeInSentence = (pos: number): boolean => {
    for (let k = pos - 1; k >= 0; k -= 1) {
      if (SENTENCE_DELIM_RE.test(haystack[k])) {
        return false;
      }
      if (isWordChar(haystack[k])) {
        return true;
      }
    }
    return false;
  };
  const hasWordAfterInSentence = (pos: number): boolean => {
    for (let k = pos; k < haystack.length; k += 1) {
      if (SENTENCE_DELIM_RE.test(haystack[k])) {
        return false;
      }
      if (isWordChar(haystack[k])) {
        return true;
      }
    }
    return false;
  };

  let bestAt = -1;
  let bestScore = -1;
  let searchFrom = 0;
  let at = -1;
  while ((at = hay.norm.indexOf(needle.norm, searchFrom)) !== -1) {
    const normEnd = at + needle.norm.length;
    const candStart = hay.map[at];
    const candEnd = hay.map[normEnd - 1] + 1;
    const isFull = at === 0 && normEnd === hay.norm.length;
    const isStandaloneSentence =
      !hasWordBeforeInSentence(candStart) && !hasWordAfterInSentence(candEnd);
    const leftBoundary = at === 0 || hay.norm[at - 1] === ' ';
    const rightBoundary = normEnd === hay.norm.length || hay.norm[normEnd] === ' ';
    const score =
      (isFull ? 2000 : 0) +
      (isStandaloneSentence ? 1000 : 0) +
      (leftBoundary ? 50 : 0) +
      (rightBoundary ? 50 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestAt = at;
    }
    searchFrom = at + 1;
  }

  if (bestAt < 0) {
    return null;
  }

  const start = hay.map[bestAt];
  const lastNormIdx = bestAt + needle.norm.length - 1;
  let end = hay.map[lastNormIdx] + 1;

  // Extend over immediately trailing whitespace/punctuation so the underline
  // wraps punctuation that belongs to the sentence (commas, full stops).
  while (end < haystack.length && !isWordChar(haystack[end])) {
    end += 1;
  }

  return {start, end};
}

/**
 * Returns true when the phrase can be found in the text using the same
 * tolerant matching used for rendering highlights.
 */
export function containsPhrase(haystack: string, phrase: string): boolean {
  return findPhraseRange(haystack, phrase) !== null;
}

export interface SegmentPhraseSlice {
  segmentIdx: number;
  start: number;
  end: number;
  startRatio: number;
  endRatio: number;
}

export interface SegmentPhraseMatch {
  slices: SegmentPhraseSlice[];
  startSegmentIdx: number;
  endSegmentIdx: number;
  startRatioInFirst: number;
  endRatioInLast: number;
  globalStartRatio: number;
}

/**
 * Matches `phrase` across a sequence of ordered segments (sentences or TTS chunks),
 * handling single-word, partial-word, single-sentence, and multi-sentence highlights,
 * and projects the matched range back onto each overlapping segment.
 */
export function findPhraseAcrossSegments(
  segments: string[],
  phrase: string,
): SegmentPhraseMatch | null {
  const cleanPhrase = (phrase || '')
    .replace(/\[pause:\s*[^\]]+\]/gi, ' ')
    .trim();
  if (!cleanPhrase || segments.length === 0) {
    return null;
  }

  const segMeta: Array<{
    idx: number;
    text: string;
    start: number;
    end: number;
  }> = [];
  const pieces: string[] = [];
  let cursor = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const raw = segments[i] || '';
    if (i > 0) {
      pieces.push(' ');
      cursor += 1;
    }
    const start = cursor;
    pieces.push(raw);
    cursor += raw.length;
    segMeta.push({idx: i, text: raw, start, end: cursor});
  }

  const joined = pieces.join('');
  if (!joined.trim()) {
    return null;
  }

  const hay = buildCanonical(joined);
  const needle = buildCanonical(cleanPhrase);
  if (!needle.norm) {
    return null;
  }

  let bestMatch: SegmentPhraseMatch | null = null;
  let bestScore = -1;
  let searchFrom = 0;
  let at = -1;

  while ((at = hay.norm.indexOf(needle.norm, searchFrom)) !== -1) {
    const normEnd = at + needle.norm.length;
    const matchStart = hay.map[at];
    const lastNormIdx = normEnd - 1;
    const matchEnd = hay.map[lastNormIdx] + 1;

    const slices: SegmentPhraseSlice[] = [];
    for (const seg of segMeta) {
      if (!seg.text) {
        continue;
      }
      const overlapStart = Math.max(seg.start, matchStart);
      let overlapEnd = Math.min(seg.end, matchEnd);
      if (overlapStart >= overlapEnd) {
        continue;
      }
      // Extend over immediately trailing punctuation inside this segment only
      // (never past a segment boundary, and never over letters of an incomplete word).
      while (overlapEnd < seg.end && !isWordChar(joined[overlapEnd])) {
        overlapEnd += 1;
      }
      let localStart = overlapStart - seg.start;
      let localEnd = overlapEnd - seg.start;
      while (localStart < localEnd && WHITESPACE_RE.test(seg.text[localStart])) {
        localStart += 1;
      }
      while (localEnd > localStart && WHITESPACE_RE.test(seg.text[localEnd - 1])) {
        localEnd -= 1;
      }
      if (localStart >= localEnd) {
        continue;
      }
      const len = Math.max(1, seg.text.length);
      slices.push({
        segmentIdx: seg.idx,
        start: localStart,
        end: localEnd,
        startRatio: localStart / len,
        endRatio: localEnd / len,
      });
    }

    if (slices.length > 0) {
      const first = slices[0];
      const last = slices[slices.length - 1];
      const firstSeg = segments[first.segmentIdx] || '';
      const lastSeg = segments[last.segmentIdx] || '';
      const cleanBefore = !WORD_CHAR_RE.test(firstSeg.slice(0, first.start));
      const cleanAfter = !WORD_CHAR_RE.test(lastSeg.slice(last.end));
      const leftBoundary = at === 0 || hay.norm[at - 1] === ' ';
      const rightBoundary =
        normEnd === hay.norm.length || hay.norm[normEnd] === ' ';

      const score =
        (cleanBefore && cleanAfter ? 10000 : 0) +
        (cleanBefore ? 50 : 0) +
        (cleanAfter ? 50 : 0) +
        (leftBoundary ? 25 : 0) +
        (rightBoundary ? 25 : 0);

      if (score > bestScore) {
        bestScore = score;
        bestMatch = {
          slices,
          startSegmentIdx: first.segmentIdx,
          endSegmentIdx: last.segmentIdx,
          startRatioInFirst: first.startRatio,
          endRatioInLast: last.endRatio,
          globalStartRatio: matchStart / Math.max(1, joined.length),
        };
      }
    }

    searchFrom = at + 1;
  }

  return bestMatch;
}

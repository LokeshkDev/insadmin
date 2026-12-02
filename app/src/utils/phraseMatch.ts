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

  const at = hay.norm.indexOf(needle.norm);
  if (at < 0) {
    return null;
  }

  const start = hay.map[at];
  const lastNormIdx = at + needle.norm.length - 1;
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

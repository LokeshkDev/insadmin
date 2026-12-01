const SENTENCE_END = /[.!?]/;
const CLOSING_MARK = /["')\]]/;

export function splitSentences(text: string): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [];
  }

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (!SENTENCE_END.test(char)) {
      continue;
    }

    const previous = clean[i - 1] || '';
    const next = clean[i + 1] || '';
    if (char === '.' && /\d/.test(previous) && /\d/.test(next)) {
      continue;
    }

    let end = i + 1;
    while (end < clean.length && SENTENCE_END.test(clean[end])) {
      end += 1;
    }
    while (end < clean.length && CLOSING_MARK.test(clean[end])) {
      end += 1;
    }

    const after = clean[end] || '';
    if (after && !/\s/.test(after)) {
      i = end - 1;
      continue;
    }

    const sentence = clean.slice(start, end).trim();
    if (sentence) {
      sentences.push(sentence);
    }
    start = end;
    i = end - 1;
  }

  const tail = clean.slice(start).trim();
  if (tail) {
    sentences.push(tail);
  }

  return sentences;
}

export default splitSentences;

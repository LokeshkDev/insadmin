import {splitSentences} from './sentenceSplitter';

export interface InlineStyleRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface RichSentenceSegment {
  text: string;
  runs: InlineStyleRun[];
  sentenceIndex: number;
}

export interface RichTableCell {
  runs: InlineStyleRun[];
  plainText: string;
  align?: 'left' | 'center' | 'right';
  isHeader?: boolean;
  colSpan?: number;
  rowSpan?: number;
  spokenStart?: number;
  spokenEnd?: number;
}

export interface RichTableRow {
  isHeader?: boolean;
  cells: RichTableCell[];
  spokenText: string;
  sentenceIndex: number;
}

export interface RichBlock {
  type: 'paragraph' | 'heading' | 'bullet' | 'numbered' | 'table';
  align?: 'left' | 'center' | 'right';
  listIndex?: number;
  plainText: string;
  runs: InlineStyleRun[];
  sentences: RichSentenceSegment[];
  tableRows?: RichTableRow[];
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = parseInt(code, 10);
      return Number.isFinite(n) && n > 0 ? String.fromCharCode(n) : '';
    });
}

function normalizeInlineRuns(runs: InlineStyleRun[]): InlineStyleRun[] {
  const merged: InlineStyleRun[] = [];
  for (const run of runs) {
    if (!run.text) {
      continue;
    }
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic) &&
      Boolean(prev.underline) === Boolean(run.underline)
    ) {
      prev.text += run.text;
    } else {
      merged.push({...run});
    }
  }
  return merged;
}

function trimRunsEdges(runs: InlineStyleRun[]): InlineStyleRun[] {
  const copy = runs.map(r => ({...r}));
  while (copy.length > 0 && !copy[0].text.trim()) {
    copy.shift();
  }
  if (copy.length > 0) {
    copy[0].text = copy[0].text.replace(/^\s+/, '');
  }
  while (copy.length > 0 && !copy[copy.length - 1].text.trim()) {
    copy.pop();
  }
  if (copy.length > 0) {
    copy[copy.length - 1].text = copy[copy.length - 1].text.replace(/\s+$/, '');
  }
  return copy.filter(r => r.text.length > 0);
}

function sliceRunsByRange(
  runs: InlineStyleRun[],
  start: number,
  end: number,
): InlineStyleRun[] {
  if (end <= start) {
    return [];
  }
  const sliced: InlineStyleRun[] = [];
  let cursor = 0;
  for (const run of runs) {
    const runStart = cursor;
    const runEnd = cursor + run.text.length;
    cursor = runEnd;

    if (runEnd <= start || runStart >= end) {
      continue;
    }
    const localStart = Math.max(0, start - runStart);
    const localEnd = Math.min(run.text.length, end - runStart);
    const piece = run.text.slice(localStart, localEnd);
    if (piece.length > 0) {
      sliced.push({
        text: piece,
        bold: run.bold,
        italic: run.italic,
        underline: run.underline,
      });
    }
  }
  return normalizeInlineRuns(sliced);
}

/**
 * Splits a block's styled inline runs cleanly across sentence boundaries
 * while preserving bold / italic / underline formatting inside each sentence.
 */
function buildBlockSentences(
  runs: InlineStyleRun[],
  startSentenceIndex: number,
): {sentences: RichSentenceSegment[]; nextSentenceIndex: number; plainText: string} {
  const normalizedRuns = trimRunsEdges(normalizeInlineRuns(runs));
  const rawPlain = normalizedRuns.map(r => r.text).join('');
  const collapsedPlain = rawPlain.replace(/\s+/g, ' ').trim();

  if (!collapsedPlain) {
    return {sentences: [], nextSentenceIndex: startSentenceIndex, plainText: ''};
  }

  // Build normalized runs whose concatenated string matches collapsedPlain 1:1
  const collapsedRuns: InlineStyleRun[] = [];
  let pendingSpace = false;
  for (const run of normalizedRuns) {
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) {
        continue;
      }
      if (/^\s+$/.test(part)) {
        if (collapsedRuns.length > 0) {
          pendingSpace = true;
        }
      } else {
        const textToAdd = pendingSpace ? ` ${part}` : part;
        pendingSpace = false;
        collapsedRuns.push({
          text: textToAdd,
          bold: run.bold,
          italic: run.italic,
          underline: run.underline,
        });
      }
    }
  }
  const cleanRuns = normalizeInlineRuns(collapsedRuns);
  const fullText = cleanRuns.map(r => r.text).join('');
  const split = splitSentences(fullText);

  const segments: RichSentenceSegment[] = [];
  let cursor = 0;
  let runningIdx = startSentenceIndex;

  for (const sentenceStr of split) {
    let foundAt = fullText.indexOf(sentenceStr, cursor);
    if (foundAt < 0) {
      foundAt = fullText.indexOf(sentenceStr);
    }
    if (foundAt >= 0) {
      const segRuns = trimRunsEdges(
        sliceRunsByRange(cleanRuns, foundAt, foundAt + sentenceStr.length),
      );
      segments.push({
        text: sentenceStr,
        runs: segRuns.length > 0 ? segRuns : [{text: sentenceStr}],
        sentenceIndex: runningIdx,
      });
      cursor = foundAt + sentenceStr.length;
    } else {
      segments.push({
        text: sentenceStr,
        runs: [{text: sentenceStr}],
        sentenceIndex: runningIdx,
      });
    }
    runningIdx += 1;
  }

  return {
    sentences: segments,
    nextSentenceIndex: runningIdx,
    plainText: fullText,
  };
}

function parseStyleAttributes(attrText: string): {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
} {
  const result: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    align?: 'left' | 'center' | 'right';
  } = {};
  if (!attrText) {
    return result;
  }
  const styleMatch = attrText.match(/style\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const alignAttr = attrText.match(/align\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const styleVal = (styleMatch?.[1] || styleMatch?.[2] || '').toLowerCase();
  const rawAlign = (alignAttr?.[1] || alignAttr?.[2] || '').toLowerCase();

  if (/font-weight\s*:\s*(?:bold|[6-9]00)/i.test(styleVal)) {
    result.bold = true;
  }
  if (/font-style\s*:\s*italic/i.test(styleVal)) {
    result.italic = true;
  }
  if (/text-decoration(?:-line)?\s*:[^;]*underline/i.test(styleVal)) {
    result.underline = true;
  }
  const alignMatch = styleVal.match(/text-align\s*:\s*(left|center|right)/i);
  const resolvedAlign = alignMatch?.[1] || (rawAlign === 'center' || rawAlign === 'right' || rawAlign === 'left' ? rawAlign : undefined);
  if (resolvedAlign === 'left' || resolvedAlign === 'center' || resolvedAlign === 'right') {
    result.align = resolvedAlign;
  }
  return result;
}

interface StyleFrame {
  tag: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export function parseRichBlocks(
  bodyHtml?: string,
  plainBody?: string,
): RichBlock[] {
  const htmlSource = (bodyHtml || '').trim();
  if (htmlSource && /<[a-z][\s\S]*>/i.test(htmlSource)) {
    return parseHtmlToRichBlocks(htmlSource);
  }

  // Fallback parser: handles plain paragraphs + literal Word bullet/numbered prefixes or inline tags
  const raw = (plainBody || '').replace(/\r\n/g, '\n').trim();
  if (!raw) {
    return [];
  }

  const lines = raw.split(/\n+/);
  const blocks: RichBlock[] = [];
  let runningSentenceIndex = 0;
  let numberedCounter = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (/<(?:b|strong|i|em|u|h3)\b/i.test(line)) {
      const inlineBlocks = parseHtmlToRichBlocks(line, runningSentenceIndex);
      for (const blk of inlineBlocks) {
        blocks.push(blk);
        runningSentenceIndex += blk.sentences.length;
      }
      continue;
    }

    const bulletMatch = line.match(/^(?:•|-|\*)\s+(.+)$/);
    const numMatch = line.match(/^(\d+)[.)]\s+(.+)$/);

    let type: RichBlock['type'] = 'paragraph';
    let listIndex: number | undefined;
    let content = line;

    if (bulletMatch) {
      type = 'bullet';
      content = bulletMatch[1].trim();
      numberedCounter = 0;
    } else if (numMatch) {
      type = 'numbered';
      numberedCounter = parseInt(numMatch[1], 10) || numberedCounter + 1;
      listIndex = numberedCounter;
      content = numMatch[2].trim();
    } else {
      numberedCounter = 0;
    }

    const built = buildBlockSentences([{text: content}], runningSentenceIndex);
    if (built.sentences.length > 0) {
      blocks.push({
        type,
        listIndex,
        plainText: built.plainText,
        runs: [{text: built.plainText}],
        sentences: built.sentences,
      });
      runningSentenceIndex = built.nextSentenceIndex;
    }
  }

  return blocks;
}

function parseHtmlToRichBlocks(
  html: string,
  initialSentenceIndex = 0,
): RichBlock[] {
  const tokenRegex = /<\/?([a-zA-Z0-9]+)(\s[^>]*)?\s*\/?>/g;
  const blocks: RichBlock[] = [];
  const styleStack: StyleFrame[] = [];
  const listStack: Array<'ul' | 'ol'> = [];
  const listCounters: number[] = [];

  let currentBlockType: RichBlock['type'] = 'paragraph';
  let currentAlign: 'left' | 'center' | 'right' | undefined;
  let currentListIdx: number | undefined;
  let currentRuns: InlineStyleRun[] = [];
  let sentenceCounter = initialSentenceIndex;

  // Table accumulator state
  let inTable = false;
  let inThead = false;
  let inRow = false;
  let inCell = false;
  let currentRowIsHeader = false;
  let currentRowCells: Array<{
    runs: InlineStyleRun[];
    plainText: string;
    align?: 'left' | 'center' | 'right';
    isHeader?: boolean;
    colSpan?: number;
    rowSpan?: number;
  }> = [];
  let currentCellIsHeader = false;
  let currentCellAlign: 'left' | 'center' | 'right' | undefined;
  let currentCellColSpan = 1;
  let currentCellRowSpan = 1;
  let currentCellRuns: InlineStyleRun[] = [];
  let pendingTableRows: Array<{
    isHeader?: boolean;
    cells: typeof currentRowCells;
  }> = [];

  const parsePositiveSpan = (attrText: string, attrName: 'colspan' | 'rowspan'): number => {
    const m = attrText.match(
      new RegExp(`${attrName}\\s*=\\s*(?:"(\\d+)"|'(\\d+)'|(\\d+))`, 'i'),
    );
    const num = parseInt(m?.[1] || m?.[2] || m?.[3] || '1', 10);
    return Number.isFinite(num) && num > 1 ? Math.min(num, 12) : 1;
  };

  const finalizeCell = () => {
    if (!inCell) {
      return;
    }
    const normRuns = trimRunsEdges(normalizeInlineRuns(currentCellRuns));
    const plain = normRuns.map(r => r.text).join('').replace(/\s+/g, ' ').trim();
    currentRowCells.push({
      runs: normRuns.length > 0 ? normRuns : [{text: plain}],
      plainText: plain,
      align: currentCellAlign,
      isHeader: currentCellIsHeader,
      colSpan: currentCellColSpan > 1 ? currentCellColSpan : undefined,
      rowSpan: currentCellRowSpan > 1 ? currentCellRowSpan : undefined,
    });
    currentCellRuns = [];
    inCell = false;
    currentCellIsHeader = false;
    currentCellAlign = undefined;
    currentCellColSpan = 1;
    currentCellRowSpan = 1;
  };

  const finalizeRow = () => {
    if (!inRow) {
      return;
    }
    finalizeCell();
    const hasContent = currentRowCells.some(c => c.plainText.length > 0);
    if (currentRowCells.length > 0 && hasContent) {
      const rowHeader =
        currentRowIsHeader || currentRowCells.every(c => Boolean(c.isHeader));
      pendingTableRows.push({
        isHeader: rowHeader || undefined,
        cells: currentRowCells,
      });
    }
    currentRowCells = [];
    inRow = false;
    currentRowIsHeader = false;
  };

  const flushTable = () => {
    if (!inTable) {
      return;
    }
    finalizeRow();
    if (pendingTableRows.length > 0) {
      const builtRows: RichTableRow[] = [];
      const tableSentences: RichSentenceSegment[] = [];
      const rowPlainLines: string[] = [];

      for (const rawRow of pendingTableRows) {
        const nonEmptyIdxs = rawRow.cells
          .map((c, idx) => (c.plainText ? idx : -1))
          .filter(idx => idx >= 0);

        let cursor = 0;
        const spokenParts: string[] = [];
        const richCells: RichTableCell[] = rawRow.cells.map(cell => ({...cell}));

        nonEmptyIdxs.forEach((cellIdx, pos) => {
          const isLastCell = pos === nonEmptyIdxs.length - 1;
          let piece = richCells[cellIdx].plainText;
          if (!isLastCell) {
            piece = piece.replace(/[.!?]+$/, ';');
          }
          if (pos > 0) {
            cursor += 2; // ', ' separator
          }
          richCells[cellIdx].spokenStart = cursor;
          richCells[cellIdx].spokenEnd = cursor + piece.length;
          cursor += piece.length;
          spokenParts.push(piece);
        });

        let rowSpoken = spokenParts.join(', ').trim();
        if (rowSpoken && !/[.!?]$/.test(rowSpoken)) {
          rowSpoken = `${rowSpoken}.`;
        }
        const rowSentenceIdx = sentenceCounter;
        if (rowSpoken) {
          sentenceCounter += 1;
          rowPlainLines.push(rowSpoken);
          tableSentences.push({
            text: rowSpoken,
            runs: [{text: rowSpoken}],
            sentenceIndex: rowSentenceIdx,
          });
        }
        builtRows.push({
          isHeader: rawRow.isHeader,
          cells: richCells,
          spokenText: rowSpoken,
          sentenceIndex: rowSentenceIdx,
        });
      }

      if (builtRows.length > 0) {
        const joinedPlain = rowPlainLines.join('\n');
        blocks.push({
          type: 'table',
          plainText: joinedPlain,
          runs: [{text: joinedPlain}],
          sentences: tableSentences,
          tableRows: builtRows,
        });
      }
    }
    pendingTableRows = [];
    inTable = false;
    inThead = false;
    inRow = false;
    inCell = false;
  };

  const flushBlock = () => {
    if (currentRuns.length === 0) {
      currentAlign = undefined;
      return;
    }
    let effectiveRuns = currentRuns;
    let effectiveType = currentBlockType;
    let effectiveListIdx = currentListIdx;

    if (effectiveType === 'paragraph') {
      const normalizedStart = trimRunsEdges(normalizeInlineRuns(effectiveRuns));
      const joined = normalizedStart.map(r => r.text).join('');
      const bulletPrefix = joined.match(/^(?:•|-|\*|▪|◦)\s+/);
      const numPrefix = !bulletPrefix ? joined.match(/^(\d+)[.)]\s+/) : null;
      if (bulletPrefix) {
        effectiveType = 'bullet';
        effectiveListIdx = undefined;
        effectiveRuns = sliceRunsByRange(
          normalizedStart,
          bulletPrefix[0].length,
          joined.length,
        );
      } else if (numPrefix) {
        effectiveType = 'numbered';
        effectiveListIdx = parseInt(numPrefix[1], 10) || 1;
        effectiveRuns = sliceRunsByRange(
          normalizedStart,
          numPrefix[0].length,
          joined.length,
        );
      }
    }

    const built = buildBlockSentences(effectiveRuns, sentenceCounter);
    if (built.sentences.length > 0) {
      blocks.push({
        type: effectiveType,
        align: currentAlign,
        listIndex: effectiveListIdx,
        plainText: built.plainText,
        runs: normalizeInlineRuns(effectiveRuns),
        sentences: built.sentences,
      });
      sentenceCounter = built.nextSentenceIndex;
    }
    currentRuns = [];
    currentAlign = undefined;
    currentListIdx = undefined;
  };

  const currentStyle = (): {bold?: boolean; italic?: boolean; underline?: boolean} => {
    let bold = false;
    let italic = false;
    let underline = false;
    for (const f of styleStack) {
      if (f.bold) bold = true;
      if (f.italic) italic = true;
      if (f.underline) underline = true;
    }
    return {
      bold: bold || undefined,
      italic: italic || undefined,
      underline: underline || undefined,
    };
  };

  const pushText = (rawText: string) => {
    const decoded = decodeHtmlEntities(rawText).replace(/\u00A0/g, ' ');
    if (!decoded) {
      return;
    }
    const st = currentStyle();
    const run: InlineStyleRun = {
      text: decoded,
      bold: st.bold || (inCell && currentCellIsHeader ? true : undefined),
      italic: st.italic,
      underline: st.underline,
    };
    if (inTable) {
      if (inCell) {
        currentCellRuns.push(run);
      }
      return;
    }
    currentRuns.push(run);
  };

  let lastIndex = 0;
  let match: RegExpExecArray | null = null;

  while ((match = tokenRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      pushText(html.slice(lastIndex, match.index));
    }
    lastIndex = tokenRegex.lastIndex;

    const fullTag = match[0];
    const isClosing = fullTag.startsWith('</');
    const tag = (match[1] || '').toLowerCase();
    const attrs = match[2] || '';

    if (tag === 'br') {
      if (inCell) {
        currentCellRuns.push({text: ' '});
      } else if (!inTable) {
        flushBlock();
      }
      continue;
    }

    if (tag === 'table') {
      if (!isClosing) {
        flushBlock();
        if (inTable) {
          flushTable();
        }
        inTable = true;
        inThead = false;
        pendingTableRows = [];
      } else {
        flushTable();
        currentBlockType = 'paragraph';
      }
      continue;
    }

    if (inTable) {
      if (!isClosing) {
        if (tag === 'thead') {
          inThead = true;
        } else if (tag === 'tbody') {
          inThead = false;
        } else if (tag === 'tr') {
          finalizeRow();
          inRow = true;
          currentRowIsHeader = inThead;
          currentRowCells = [];
        } else if (tag === 'th' || tag === 'td') {
          if (!inRow) {
            inRow = true;
            currentRowIsHeader = inThead;
            currentRowCells = [];
          }
          finalizeCell();
          inCell = true;
          currentCellIsHeader = tag === 'th' || inThead;
          currentCellAlign = parseStyleAttributes(attrs).align;
          currentCellColSpan = parsePositiveSpan(attrs, 'colspan');
          currentCellRowSpan = parsePositiveSpan(attrs, 'rowspan');
          currentCellRuns = [];
        } else if (tag === 'b' || tag === 'strong') {
          styleStack.push({tag, bold: true, italic: false, underline: false});
        } else if (tag === 'i' || tag === 'em') {
          styleStack.push({tag, bold: false, italic: true, underline: false});
        } else if (tag === 'u') {
          styleStack.push({tag, bold: false, italic: false, underline: true});
        } else if (tag === 'span') {
          const parsed = parseStyleAttributes(attrs);
          styleStack.push({
            tag,
            bold: Boolean(parsed.bold),
            italic: Boolean(parsed.italic),
            underline: Boolean(parsed.underline),
          });
        }
      } else {
        if (tag === 'thead') {
          inThead = false;
        } else if (tag === 'tr') {
          finalizeRow();
        } else if (tag === 'th' || tag === 'td') {
          finalizeCell();
        } else if (tag === 'p' || tag === 'div' || tag === 'li') {
          if (inCell && currentCellRuns.length > 0) {
            currentCellRuns.push({text: ' '});
          }
        } else if (
          tag === 'b' ||
          tag === 'strong' ||
          tag === 'i' ||
          tag === 'em' ||
          tag === 'u' ||
          tag === 'span'
        ) {
          for (let idx = styleStack.length - 1; idx >= 0; idx -= 1) {
            if (styleStack[idx].tag === tag) {
              styleStack.splice(idx, 1);
              break;
            }
          }
        }
      }
      continue;
    }

    if (!isClosing) {
      if (tag === 'ul' || tag === 'ol') {
        flushBlock();
        listStack.push(tag);
        listCounters.push(0);
      } else if (tag === 'li') {
        flushBlock();
        const activeList = listStack[listStack.length - 1] || 'ul';
        if (activeList === 'ol') {
          const nextNum = (listCounters[listCounters.length - 1] || 0) + 1;
          listCounters[listCounters.length - 1] = nextNum;
          currentBlockType = 'numbered';
          currentListIdx = nextNum;
        } else {
          currentBlockType = 'bullet';
          currentListIdx = undefined;
        }
        currentAlign = parseStyleAttributes(attrs).align;
      } else if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        flushBlock();
        currentBlockType = 'heading';
        currentAlign = parseStyleAttributes(attrs).align;
      } else if (tag === 'p' || tag === 'div') {
        if (listStack.length === 0) {
          flushBlock();
          currentBlockType = 'paragraph';
          currentAlign = parseStyleAttributes(attrs).align;
        } else if (currentRuns.length > 0) {
          currentRuns.push({text: ' '});
        }
      } else if (tag === 'b' || tag === 'strong') {
        styleStack.push({tag, bold: true, italic: false, underline: false});
      } else if (tag === 'i' || tag === 'em') {
        styleStack.push({tag, bold: false, italic: true, underline: false});
      } else if (tag === 'u') {
        styleStack.push({tag, bold: false, italic: false, underline: true});
      } else if (tag === 'span') {
        const parsed = parseStyleAttributes(attrs);
        styleStack.push({
          tag,
          bold: Boolean(parsed.bold),
          italic: Boolean(parsed.italic),
          underline: Boolean(parsed.underline),
        });
      }
    } else {
      if (tag === 'ul' || tag === 'ol') {
        flushBlock();
        if (listStack.length > 0) {
          listStack.pop();
          listCounters.pop();
        }
        currentBlockType = 'paragraph';
      } else if (tag === 'li' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        flushBlock();
        currentBlockType = 'paragraph';
      } else if (tag === 'p' || tag === 'div') {
        if (listStack.length === 0) {
          flushBlock();
          currentBlockType = 'paragraph';
        }
      } else if (
        tag === 'b' ||
        tag === 'strong' ||
        tag === 'i' ||
        tag === 'em' ||
        tag === 'u' ||
        tag === 'span'
      ) {
        for (let idx = styleStack.length - 1; idx >= 0; idx -= 1) {
          if (styleStack[idx].tag === tag) {
            styleStack.splice(idx, 1);
            break;
          }
        }
      }
    }
  }

  if (lastIndex < html.length) {
    pushText(html.slice(lastIndex));
  }
  if (inTable) {
    flushTable();
  }
  flushBlock();

  return blocks;
}

/**
 * Strips inline formatting / HTML tags cleanly into normalized plain text
 * suitable for TTS narration, word counts, and linked-phrase matching.
 */
export function stripRichMarkupToPlainText(rawOrHtml: string): string {
  const blocks = parseRichBlocks(rawOrHtml, rawOrHtml);
  if (blocks.length === 0) {
    return (rawOrHtml || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return blocks.map(b => b.plainText).filter(Boolean).join('\n\n');
}

/**
 * Converts quick inline tags (`<b>`, `<i>`, `<u>`, `<h3>`) or literal
 * `• ` / `1. ` lines edited on Tablet Admin into clean sanitized `bodyHtml`.
 */
export function convertQuickMarkupToBodyHtml(rawText: string): string {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return '';
  }
  // If user already wrote structural HTML blocks, return trimmed input
  if (/<(?:p|ul|ol|li|div|h3|table)\b/i.test(trimmed)) {
    return trimmed;
  }
  const lines = trimmed.replace(/\r\n/g, '\n').split(/\n+/);
  const out: string[] = [];
  let openList: 'ul' | 'ol' | null = null;

  const closeList = () => {
    if (openList) {
      out.push(`</${openList}>`);
      openList = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const bulletMatch = line.match(/^(?:•|-|\*)\s+(.+)$/);
    const numMatch = line.match(/^(\d+)[.)]\s+(.+)$/);
    if (bulletMatch) {
      if (openList !== 'ul') {
        closeList();
        out.push('<ul>');
        openList = 'ul';
      }
      out.push(`<li>${bulletMatch[1].trim()}</li>`);
    } else if (numMatch) {
      if (openList !== 'ol') {
        closeList();
        out.push('<ol>');
        openList = 'ol';
      }
      out.push(`<li>${numMatch[2].trim()}</li>`);
    } else {
      closeList();
      if (/^<h3>[\s\S]*<\/h3>$/i.test(line)) {
        out.push(line);
      } else {
        out.push(`<p>${line}</p>`);
      }
    }
  }
  closeList();
  return out.join('');
}

export function bodyHtmlToQuickMarkup(bodyHtml?: string, plainBody?: string): string {
  const html = (bodyHtml || '').trim();
  if (!html) {
    return (plainBody || '').trim();
  }
  const blocks = parseRichBlocks(html, plainBody);
  if (blocks.length === 0) {
    return (plainBody || '').trim();
  }
  const serializeRuns = (runs: InlineStyleRun[]) =>
    runs
      .map(r => {
        let out = r.text;
        if (r.underline) out = `<u>${out}</u>`;
        if (r.italic) out = `<i>${out}</i>`;
        if (r.bold) out = `<b>${out}</b>`;
        return out;
      })
      .join('');

  return blocks
    .map(b => {
      if (b.type === 'table' && b.tableRows && b.tableRows.length > 0) {
        const rowsHtml = b.tableRows
          .map(r => {
            const cellsHtml = r.cells
              .map(c => {
                const tag = c.isHeader ? 'th' : 'td';
                return `<${tag}>${serializeRuns(c.runs)}</${tag}>`;
              })
              .join('');
            return `<tr>${cellsHtml}</tr>`;
          })
          .join('');
        return `<table><tbody>${rowsHtml}</tbody></table>`;
      }
      const inner = serializeRuns(b.runs);
      if (b.type === 'heading') return `<h3>${inner}</h3>`;
      if (b.type === 'bullet') return `• ${inner}`;
      if (b.type === 'numbered') return `${b.listIndex || 1}. ${inner}`;
      return inner;
    })
    .join('\n\n');
}

import React, {useCallback, useEffect, useMemo, useRef} from 'react';
import {
  Animated,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import {ImageItem, InfoPoint, Section} from '../../store/contentStore';
import {useTtsStore} from '../../store/ttsStore';
import {
  AnimaxxingPressable,
  BlinkingDot,
  MOTION_TOKENS,
  PingBeacon,
  SIGNATURE_EASING,
  StaggerReveal,
  USE_NATIVE_DRIVER,
  useReduceMotion,
  useSweepRule,
} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';
import {
  canonicalizeText,
  findPhraseAcrossSegments,
  getImageLinkedPhrases,
} from '../../utils/phraseMatch';
import {
  InlineStyleRun,
  RichBlock,
  RichSentenceSegment,
  parseRichBlocks,
} from '../../utils/richTextParser';

export interface ContentPanelProps {
  locationId: string;
  locationTitle?: string;
  locationIntro?: string;
  sections: Section[];
  infoPoints: InfoPoint[];
  images: Record<string, ImageItem[]> | ImageItem[];
  selectedSectionId: string | null;
  selectedInfoPointId?: string | null;
  onSectionChange: (sectionId: string) => void;
  onSectionDoublePress?: (sectionId: string) => void;
  onInfoPointSelect: (infoPoint: InfoPoint) => void;
  onImagePress: (images: ImageItem[], index: number) => void;
  onTTSPlay: (
    infoPoint: InfoPoint,
    startSentenceText?: string,
    startSentenceIndex?: number,
  ) => void;
}

const ContentPanel: React.FC<ContentPanelProps> = ({
  locationId,
  locationTitle,
  locationIntro,
  sections,
  infoPoints,
  images,
  selectedSectionId,
  selectedInfoPointId,
  onSectionChange,
  onSectionDoublePress,
  onInfoPointSelect,
  onImagePress,
  onTTSPlay,
}) => {
  const {height: windowHeight} = useWindowDimensions();
  const slideAnim = useRef(new Animated.Value(0)).current;
  const sectionAnim = useRef(new Animated.Value(1)).current;
  const previousSectionIdRef = useRef(selectedSectionId);
  const lastSectionTapRef = useRef<{id: string; time: number}>({
    id: '',
    time: 0,
  });

  // Auto-scroll measurement & refs
  const flatListRef = useRef<FlatList<InfoPoint> | null>(null);
  const tabsScrollRef = useRef<ScrollView | null>(null);
  const tabsViewportWidthRef = useRef(0);
  const tabsContentWidthRef = useRef(0);
  const tabLayoutsRef = useRef<Record<string, {x: number; width: number}>>({});
  const listViewportHeightRef = useRef(Math.max(240, windowHeight * 0.65));
  const cardHeightsRef = useRef<Record<string, number>>({});
  const sentencesWrapYRef = useRef<Record<string, number>>({});
  const blockYRef = useRef<Record<string, number>>({});
  const sentenceYRef = useRef<Record<string, number>>({});
  const manualScrollPauseUntilRef = useRef(0);

  const ttsStatus = useTtsStore(state => state.status);
  const currentTtsInfoPointId = useTtsStore(state => state.currentInfoPointId);
  const currentChunkText = useTtsStore(state => state.currentChunkText);
  const currentSentenceIndex = useTtsStore(state => state.currentSentenceIndex);

  const reduceMotion = useReduceMotion();
  const headerRuleAnim = useSweepRule({
    delay: 140,
    duration: 480,
    reduceMotion,
    triggerKey: locationId,
  });

  const displayedPoints = useMemo(
    () =>
      selectedSectionId
        ? infoPoints.filter(ip => ip.sectionId === selectedSectionId)
        : infoPoints,
    [infoPoints, selectedSectionId],
  );

  const activePoint =
    displayedPoints.find(ip => ip._id === selectedInfoPointId) ||
    displayedPoints[0] ||
    null;

  const parsedBlocksByPointId = useMemo(() => {
    const map: Record<
      string,
      {
        blocks: RichBlock[];
        flatSentences: Array<{
          sentence: RichSentenceSegment;
          blockIdx: number;
        }>;
      }
    > = {};
    for (const ip of displayedPoints) {
      const blocks = parseRichBlocks(ip.bodyHtml, ip.body);
      const flatSentences: Array<{
        sentence: RichSentenceSegment;
        blockIdx: number;
      }> = [];
      blocks.forEach((blk, blockIdx) => {
        blk.sentences.forEach(s => {
          flatSentences.push({sentence: s, blockIdx});
        });
      });
      map[ip._id] = {blocks, flatSentences};
    }
    return map;
  }, [displayedPoints]);

  const getActiveSentenceForPoint = useCallback(
    (
      pointId: string,
      flatSentences: Array<{sentence: RichSentenceSegment; blockIdx: number}>,
    ): {activeIdx: number; activeBlockIdx: number} => {
      const isSpeakingThis =
        ttsStatus === 'playing' && currentTtsInfoPointId === pointId;
      const isPausedThis =
        ttsStatus === 'paused' && currentTtsInfoPointId === pointId;
      if ((!isSpeakingThis && !isPausedThis) || flatSentences.length === 0) {
        return {activeIdx: -1, activeBlockIdx: -1};
      }

      const cardChunk = currentChunkText.trim();
      const canonicalChunk = canonicalizeText(cardChunk);
      let matchEntry =
        canonicalChunk.length > 0
          ? flatSentences.find(
              entry => canonicalizeText(entry.sentence.text) === canonicalChunk,
            )
          : undefined;

      if (!matchEntry && canonicalChunk.length >= 4) {
        matchEntry = flatSentences.find(entry => {
          const canSent = canonicalizeText(entry.sentence.text);
          if (canSent.length < 4) {
            return false;
          }
          if (canSent.includes(canonicalChunk)) {
            return true;
          }
          return (
            canonicalChunk.includes(canSent) &&
            canSent.length >= Math.floor(canonicalChunk.length * 0.55)
          );
        });
      }

      if (!matchEntry && cardChunk.length > 0) {
        matchEntry = flatSentences.find(
          entry =>
            entry.sentence.text.includes(cardChunk) ||
            cardChunk.includes(entry.sentence.text),
        );
      }

      const fallbackPos =
        currentSentenceIndex > 0
          ? Math.min(currentSentenceIndex - 1, flatSentences.length - 1)
          : 0;

      if (!matchEntry && canonicalChunk.length > 0) {
        const chunkTokens = canonicalChunk.split(' ').filter(t => t.length > 1);
        if (chunkTokens.length > 0) {
          const chunkSet = new Set(chunkTokens);
          let bestIdx = -1;
          let bestScore = 0;
          let bestDist = Infinity;
          for (let i = 0; i < flatSentences.length; i += 1) {
            const canSent = canonicalizeText(flatSentences[i].sentence.text);
            if (!canSent) {
              continue;
            }
            const sentTokens = canSent.split(' ').filter(t => t.length > 1);
            if (sentTokens.length === 0) {
              continue;
            }
            let shared = 0;
            for (const tok of sentTokens) {
              if (chunkSet.has(tok)) {
                shared += 1;
              }
            }
            const score = shared / Math.max(chunkTokens.length, sentTokens.length);
            const dist = Math.abs(i - fallbackPos);
            if (score > bestScore || (score === bestScore && dist < bestDist)) {
              bestScore = score;
              bestDist = dist;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0 && bestScore >= 0.35) {
            matchEntry = flatSentences[bestIdx];
          }
        }
      }

      if (matchEntry) {
        return {
          activeIdx: matchEntry.sentence.sentenceIndex,
          activeBlockIdx: matchEntry.blockIdx,
        };
      }

      const fallback = flatSentences[fallbackPos];
      return {
        activeIdx: fallback.sentence.sentenceIndex,
        activeBlockIdx: fallback.blockIdx,
      };
    },
    [currentChunkText, currentSentenceIndex, currentTtsInfoPointId, ttsStatus],
  );

  // Adaptive auto-scroll keyed to device FlatList viewport height
  useEffect(() => {
    if (ttsStatus !== 'playing' || !currentTtsInfoPointId) {
      return;
    }
    if (Date.now() < manualScrollPauseUntilRef.current) {
      return;
    }

    const cardIdx = displayedPoints.findIndex(
      ip => ip._id === currentTtsInfoPointId,
    );
    if (cardIdx < 0) {
      return;
    }
    const parsed = parsedBlocksByPointId[currentTtsInfoPointId];
    if (!parsed || parsed.flatSentences.length === 0) {
      return;
    }

    const {activeIdx, activeBlockIdx} = getActiveSentenceForPoint(
      currentTtsInfoPointId,
      parsed.flatSentences,
    );
    if (activeIdx < 0) {
      return;
    }

    const timer = setTimeout(() => {
      if (Date.now() < manualScrollPauseUntilRef.current) {
        return;
      }

      let precedingMeasured = true;
      let cardOffsetTop = 0;
      for (let i = 0; i < cardIdx; i += 1) {
        const h = cardHeightsRef.current[displayedPoints[i]._id];
        if (typeof h !== 'number' || h <= 0) {
          precedingMeasured = false;
          break;
        }
        cardOffsetTop += h + spacing.md;
      }

      if (!precedingMeasured) {
        try {
          flatListRef.current?.scrollToIndex({
            index: cardIdx,
            viewPosition: 0.25,
            animated: true,
          });
        } catch {
          // Ignore unmeasured scroll failure
        }
        return;
      }

      const wrapY = sentencesWrapYRef.current[currentTtsInfoPointId] ?? 54;
      const blockY =
        blockYRef.current[`${currentTtsInfoPointId}_${activeBlockIdx}`] ?? 0;
      const sentY =
        sentenceYRef.current[`${currentTtsInfoPointId}_${activeIdx}`] ?? 0;
      const absoluteSentenceY = cardOffsetTop + wrapY + blockY + sentY;

      const viewportH = Math.max(
        200,
        listViewportHeightRef.current || windowHeight * 0.65,
      );
      const targetOffset = Math.max(
        0,
        absoluteSentenceY - Math.round(viewportH * 0.36),
      );

      flatListRef.current?.scrollToOffset({
        offset: targetOffset,
        animated: true,
      });
    }, 60);

    return () => clearTimeout(timer);
  }, [
    currentChunkText,
    currentSentenceIndex,
    currentTtsInfoPointId,
    displayedPoints,
    getActiveSentenceForPoint,
    parsedBlocksByPointId,
    ttsStatus,
    windowHeight,
  ]);

  const ensureActiveTabVisible = useCallback((sectionId: string | null) => {
    if (!sectionId) {
      return;
    }
    const tab = tabLayoutsRef.current[sectionId];
    const viewportW = tabsViewportWidthRef.current;
    if (!tab || viewportW <= 0 || !tabsScrollRef.current) {
      return;
    }
    const centered = tab.x + tab.width / 2 - viewportW / 2;
    const maxOffset =
      tabsContentWidthRef.current > viewportW
        ? tabsContentWidthRef.current - viewportW
        : Math.max(0, centered);
    const targetX = Math.max(0, Math.min(maxOffset, centered));
    tabsScrollRef.current.scrollTo({x: targetX, animated: true});
  }, []);

  useEffect(() => {
    ensureActiveTabVisible(selectedSectionId);
  }, [ensureActiveTabVisible, selectedSectionId, sections.length]);

  const handleSectionPillPress = (sectionId: string) => {
    const now = Date.now();
    const isDouble =
      lastSectionTapRef.current.id === sectionId &&
      now - lastSectionTapRef.current.time < 420;
    lastSectionTapRef.current = {id: sectionId, time: now};
    onSectionChange(sectionId);
    if (isDouble && onSectionDoublePress) {
      lastSectionTapRef.current = {id: '', time: 0};
      onSectionDoublePress(sectionId);
    }
  };

  useEffect(() => {
    slideAnim.stopAnimation();
    if (reduceMotion) {
      slideAnim.setValue(0);
      return;
    }
    slideAnim.setValue(MOTION_TOKENS.distance.page);
    const anim = Animated.timing(slideAnim, {
      toValue: 0,
      duration: MOTION_TOKENS.duration.page,
      easing: SIGNATURE_EASING,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [locationId, slideAnim, reduceMotion]);

  useEffect(() => {
    if (previousSectionIdRef.current === selectedSectionId) {
      return;
    }
    previousSectionIdRef.current = selectedSectionId;

    sectionAnim.stopAnimation();
    if (reduceMotion) {
      sectionAnim.setValue(1);
      return;
    }

    sectionAnim.setValue(0);
    const anim = Animated.timing(sectionAnim, {
      toValue: 1,
      duration: MOTION_TOKENS.duration.component,
      easing: SIGNATURE_EASING,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [selectedSectionId, sectionAnim, reduceMotion]);

  const getImagesForInfoPoint = (infoPointId: string): ImageItem[] => {
    if (Array.isArray(images)) {
      return images.filter(img => img.infoPointId === infoPointId);
    }
    return images[infoPointId] ?? [];
  };

  /**
   * Renders rich formatted runs (bold/italic/underline) while slicing around
   * any clickable amber-underlined `linkedPhrase` triggers.
   */
  const renderRunsWithHighlights = (
    runs: InlineStyleRun[],
    fullSentence: string,
    precomputedRanges: Array<{start: number; end: number; image: ImageItem}>,
    baseStyle?: TextStyle,
    uppercase = false,
  ) => {
    const runStyleFor = (r: InlineStyleRun): TextStyle => ({
      fontWeight: r.bold ? typography.fontWeightBold : baseStyle?.fontWeight,
      fontStyle: r.italic ? 'italic' : undefined,
      textDecorationLine: r.underline ? 'underline' : undefined,
    });

    const renderPlainRunsSlice = (
      sliceStart: number,
      sliceEnd: number,
      keyPrefix: string,
    ): React.ReactNode[] => {
      const nodes: React.ReactNode[] = [];
      let cursor = 0;
      runs.forEach((run, rIdx) => {
        const rStart = cursor;
        const rEnd = cursor + run.text.length;
        cursor = rEnd;
        if (rEnd <= sliceStart || rStart >= sliceEnd) {
          return;
        }
        const localStart = Math.max(0, sliceStart - rStart);
        const localEnd = Math.min(run.text.length, sliceEnd - rStart);
        const rawPiece = run.text.slice(localStart, localEnd);
        const piece = uppercase ? rawPiece.toUpperCase() : rawPiece;
        if (!piece) {
          return;
        }
        if (run.bold || run.italic || run.underline) {
          nodes.push(
            <Text key={`${keyPrefix}_r${rIdx}`} style={runStyleFor(run)}>
              {piece}
            </Text>,
          );
        } else {
          nodes.push(piece);
        }
      });
      return nodes;
    };

    if (precomputedRanges.length === 0) {
      return <>{renderPlainRunsSlice(0, fullSentence.length, 'plain')}</>;
    }

    const sorted = [...precomputedRanges].sort(
      (a, b) => a.start - b.start || b.end - a.end,
    );
    const merged: Array<{start: number; end: number; images: ImageItem[]}> = [];
    for (const m of sorted) {
      if (merged.length === 0) {
        merged.push({start: m.start, end: m.end, images: [m.image]});
        continue;
      }
      const last = merged[merged.length - 1];
      if (m.start >= last.end) {
        merged.push({start: m.start, end: m.end, images: [m.image]});
      } else {
        if (!last.images.some(existing => existing._id === m.image._id)) {
          last.images.push(m.image);
        }
        if (m.end > last.end) {
          last.end = m.end;
        }
      }
    }

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    merged.forEach((m, i) => {
      if (m.start > cursor) {
        parts.push(...renderPlainRunsSlice(cursor, m.start, `pre_${i}`));
      }
      const snippet = fullSentence.slice(m.start, m.end);
      parts.push(
        <Text
          key={`hl_${i}_${m.start}`}
          style={styles.linkedPhraseText}
          accessibilityRole="link"
          accessibilityLabel={`View image for ${snippet}`}
          onPress={e => {
            (e as unknown as {stopPropagation?: () => void})?.stopPropagation?.();
            onImagePress(m.images, 0);
          }}>
          {renderPlainRunsSlice(m.start, m.end, `hl_${i}`)}
        </Text>,
      );
      cursor = m.end;
    });
    if (cursor < fullSentence.length) {
      parts.push(...renderPlainRunsSlice(cursor, fullSentence.length, 'tail'));
    }
    return <>{parts}</>;
  };

  const phraseRangesByPointId = useMemo(() => {
    const out: Record<
      string,
      Record<number, Array<{start: number; end: number; image: ImageItem}>>
    > = {};
    for (const ip of displayedPoints) {
      const parsed = parsedBlocksByPointId[ip._id];
      if (!parsed || parsed.flatSentences.length === 0) {
        out[ip._id] = {};
        continue;
      }
      const itemImages = getImagesForInfoPoint(ip._id);
      const flatSegTexts = parsed.flatSentences.map(s => s.sentence.text);
      const perSentenceRanges: Record<
        number,
        Array<{start: number; end: number; image: ImageItem}>
      > = {};
      for (const img of itemImages) {
        const phrases = getImageLinkedPhrases(img);
        for (const raw of phrases) {
          if (raw.length < 2) {
            continue;
          }
          const matched = findPhraseAcrossSegments(flatSegTexts, raw);
          if (!matched) {
            continue;
          }
          for (const slice of matched.slices) {
            const segIdx =
              parsed.flatSentences[slice.segmentIdx]?.sentence.sentenceIndex;
            if (segIdx === undefined) {
              continue;
            }
            if (!perSentenceRanges[segIdx]) {
              perSentenceRanges[segIdx] = [];
            }
            perSentenceRanges[segIdx].push({
              start: slice.start,
              end: slice.end,
              image: img,
            });
          }
        }
      }
      out[ip._id] = perSentenceRanges;
    }
    return out;
  }, [displayedPoints, getImagesForInfoPoint, parsedBlocksByPointId]);

  const renderInfoPoint = ({
    item,
    index,
  }: {
    item: InfoPoint;
    index: number;
  }) => {
    const itemImages = getImagesForInfoPoint(item._id);
    const isSelected = activePoint?._id === item._id;
    const isSpeakingThis =
      ttsStatus === 'playing' && currentTtsInfoPointId === item._id;
    const isPausedThis =
      ttsStatus === 'paused' && currentTtsInfoPointId === item._id;

    const parsed = parsedBlocksByPointId[item._id] || {
      blocks: [],
      flatSentences: [],
    };
    const {activeIdx: activeSentenceIdx} = getActiveSentenceForPoint(
      item._id,
      parsed.flatSentences,
    );

    const perSentenceRanges = phraseRangesByPointId[item._id] || {};

    const renderSentenceRow = (
      seg: RichSentenceSegment,
      block: RichBlock,
      segIdx: number,
    ) => {
      const isHighlighted = activeSentenceIdx === seg.sentenceIndex;
      const isHeading = block.type === 'heading';
      const isListBlock = block.type === 'bullet' || block.type === 'numbered';
      const alignStyle: TextStyle | undefined =
        block.align === 'center'
          ? {textAlign: 'center'}
          : block.align === 'right'
            ? {textAlign: 'right'}
            : undefined;

      return (
        <View
          key={`sent_${seg.sentenceIndex}_${segIdx}`}
          style={[
            styles.sentenceRow,
            isHighlighted &&
              (isListBlock
                ? styles.listSentenceHighlighted
                : styles.sentenceHighlighted),
          ]}>
          {isHighlighted ? (
            <View style={styles.sentenceDotWrap}>
              <BlinkingDot
                color={isListBlock ? '#D97706' : '#1D5FD1'}
                size={8}
                reduceMotion={reduceMotion}
                active={ttsStatus === 'playing'}
              />
            </View>
          ) : null}
          <Text
            onPress={() => onTTSPlay(item, seg.text, seg.sentenceIndex)}
            onLayout={e => {
              sentenceYRef.current[`${item._id}_${seg.sentenceIndex}`] =
                e.nativeEvent.layout.y;
            }}
            accessibilityRole="button"
            accessibilityLabel={`Read from: ${seg.text}`}
            style={[
              styles.cardBody,
              styles.sentenceTextBlock,
              isHighlighted && styles.sentenceTextBlockActive,
              isHeading && styles.blockHeadingText,
              alignStyle,
              isHighlighted && styles.sentenceHighlightedText,
            ]}>
            {renderRunsWithHighlights(
              seg.runs,
              seg.text,
              perSentenceRanges[seg.sentenceIndex] ?? [],
              isHeading ? styles.blockHeadingText : undefined,
              isHeading,
            )}
          </Text>
        </View>
      );
    };

    return (
      <StaggerReveal
        index={index}
        baseDelay={50}
        stepMs={75}
        duration={390}
        distance={20}
        scaleFrom={0.96}
        reduceMotion={reduceMotion}
        triggerKey={`${locationId}_${selectedSectionId || 'all'}`}>
        <View
          onLayout={e => {
            cardHeightsRef.current[item._id] = e.nativeEvent.layout.height;
          }}
          style={[
            styles.card,
            isSelected && styles.cardSelected,
            isSpeakingThis && styles.cardPlaying,
          ]}>
          <View style={styles.cardHeaderRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => onInfoPointSelect(item)}
              style={styles.cardTitleWrap}>
              {isSpeakingThis ? (
                <PingBeacon
                  color="#1D5FD1"
                  size={9}
                  reduceMotion={reduceMotion}
                  active={isSpeakingThis}
                />
              ) : null}
              <Text style={styles.cardTitle}>
                {(item.title || '').toUpperCase()}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.playButton,
                isSpeakingThis && styles.playButtonActive,
              ]}
              onPress={() => onTTSPlay(item)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={
                isSpeakingThis
                  ? `Pause narration for ${item.title}`
                  : `Listen to narration for ${item.title}`
              }>
              <Text style={styles.playButtonText}>
                {isSpeakingThis ? 'PAUSE' : isPausedThis ? 'RESUME' : 'LISTEN'}
              </Text>
            </TouchableOpacity>
          </View>

          <View
            style={styles.sentencesWrap}
            onLayout={e => {
              sentencesWrapYRef.current[item._id] = e.nativeEvent.layout.y;
            }}>
                {parsed.blocks.map((block, bIdx) => {
                  const isList = block.type === 'bullet' || block.type === 'numbered';
                  const isBulletBlockActive =
                    isList &&
                    block.sentences.some(s => s.sentenceIndex === activeSentenceIdx);
                  const firstBulletSeg = block.sentences[0];
                  if (block.type === 'table' && block.tableRows && block.tableRows.length > 0) {
                    const maxCols = Math.max(
                      1,
                      ...block.tableRows.map(r =>
                        r.cells.reduce((acc, c) => acc + (c.colSpan || 1), 0),
                      ),
                    );
                    const needsHorizontalScroll = maxCols > 4;
                    const tableInner = (
                      <View
                        style={[
                          styles.tableWrap,
                          needsHorizontalScroll && styles.tableWrapWide,
                        ]}>
                        {block.tableRows.map((row, rIdx) => {
                          const isRowHighlighted =
                            row.spokenText.length > 0 &&
                            activeSentenceIdx === row.sentenceIndex;
                          const rowSentenceRanges =
                            perSentenceRanges[row.sentenceIndex] ?? [];
                          return (
                            <TouchableOpacity
                              key={`tbl_r_${rIdx}`}
                              activeOpacity={0.78}
                              disabled={!row.spokenText}
                              onPress={() => {
                                if (row.spokenText) {
                                  onTTSPlay(item, row.spokenText, row.sentenceIndex);
                                }
                              }}
                              onLayout={e => {
                                if (row.spokenText) {
                                  sentenceYRef.current[
                                    `${item._id}_${row.sentenceIndex}`
                                  ] =
                                    (blockYRef.current[`${item._id}_${bIdx}`] || 0) +
                                    e.nativeEvent.layout.y;
                                }
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={
                                row.spokenText
                                  ? `Read table row: ${row.spokenText}`
                                  : undefined
                              }
                              style={[
                                styles.tableRow,
                                row.isHeader && styles.tableHeaderRow,
                                rIdx % 2 === 1 && !row.isHeader && styles.tableAltRow,
                                rIdx === block.tableRows!.length - 1 &&
                                  styles.tableLastRow,
                                isRowHighlighted && styles.tableRowHighlighted,
                              ]}>
                              {isRowHighlighted ? (
                                <View style={styles.tableRowDotWrap}>
                                  <BlinkingDot
                                    color="#1D5FD1"
                                    size={7}
                                    reduceMotion={reduceMotion}
                                    active={ttsStatus === 'playing'}
                                  />
                                </View>
                              ) : null}
                              {row.cells.map((cell, cIdx) => {
                                const alignStyle: TextStyle | undefined =
                                  cell.align === 'center'
                                    ? {textAlign: 'center'}
                                    : cell.align === 'right'
                                      ? {textAlign: 'right'}
                                      : undefined;
                                const cellStart = cell.spokenStart ?? -1;
                                const cellEnd = cell.spokenEnd ?? -1;
                                const cellRanges: Array<{
                                  start: number;
                                  end: number;
                                  image: ImageItem;
                                }> = [];
                                if (cellStart >= 0 && cellEnd > cellStart) {
                                  for (const r of rowSentenceRanges) {
                                    const ovStart = Math.max(r.start, cellStart);
                                    const ovEnd = Math.min(r.end, cellEnd);
                                    if (ovEnd > ovStart) {
                                      cellRanges.push({
                                        start: Math.max(0, ovStart - cellStart),
                                        end: Math.min(
                                          cell.plainText.length,
                                          ovEnd - cellStart,
                                        ),
                                        image: r.image,
                                      });
                                    }
                                  }
                                }
                                return (
                                  <View
                                    key={`tbl_c_${cIdx}`}
                                    style={[
                                      styles.tableCell,
                                      {flex: cell.colSpan || 1},
                                      cIdx < row.cells.length - 1 &&
                                        styles.tableCellBorderRight,
                                    ]}>
                                    <Text
                                      style={[
                                        styles.tableCellText,
                                        row.isHeader && styles.tableHeaderCellText,
                                        alignStyle,
                                        isRowHighlighted &&
                                          styles.sentenceHighlightedText,
                                      ]}>
                                      {renderRunsWithHighlights(
                                        cell.runs,
                                        cell.plainText,
                                        cellRanges,
                                        row.isHeader
                                          ? styles.tableHeaderCellText
                                          : undefined,
                                      )}
                                    </Text>
                                  </View>
                                );
                              })}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    );
                    return (
                      <View
                        key={`blk_${bIdx}`}
                        onLayout={e => {
                          blockYRef.current[`${item._id}_${bIdx}`] =
                            e.nativeEvent.layout.y;
                        }}
                        style={styles.blockTableWrap}>
                        {needsHorizontalScroll ? (
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={true}>
                            {tableInner}
                          </ScrollView>
                        ) : (
                          tableInner
                        )}
                      </View>
                    );
                  }
                  return (
                <View
                  key={`blk_${bIdx}`}
                  onLayout={e => {
                    blockYRef.current[`${item._id}_${bIdx}`] =
                      e.nativeEvent.layout.y;
                  }}
                  style={[
                    block.type === 'heading'
                      ? styles.blockHeadingWrap
                      : isList
                        ? styles.listRow
                        : styles.blockParagraphWrap,
                  ]}>
                  {isList ? (
                    <>
                      <Text
                        onPress={
                          firstBulletSeg
                            ? () =>
                                onTTSPlay(
                                  item,
                                  firstBulletSeg.text,
                                  firstBulletSeg.sentenceIndex,
                                )
                            : undefined
                        }
                        style={[
                          styles.listMarker,
                          isBulletBlockActive && styles.listMarkerActive,
                        ]}>
                        {block.type === 'numbered'
                          ? `${block.listIndex ?? 1}.`
                          : '•'}
                      </Text>
                      <View style={styles.listBody}>
                        {block.sentences.map((seg, sIdx) =>
                          renderSentenceRow(seg, block, sIdx),
                        )}
                      </View>
                    </>
                  ) : (
                    block.sentences.map((seg, sIdx) =>
                      renderSentenceRow(seg, block, sIdx),
                    )
                  )}
                </View>
              );
            })}
          </View>
        </View>
      </StaggerReveal>
    );
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {transform: [{translateX: slideAnim}]},
      ]}>
      <View style={styles.headerCard}>
        {(() => {
          const activeSec =
            sections.find(s => s._id === selectedSectionId) ||
            sections[0] ||
            null;
          const topTitle =
            activeSec?.title || locationTitle || locationId.toUpperCase();
          const topDesc =
            (activeSec?.description || '').trim() ||
            (locationIntro || '').trim();
          const stationLabel = (locationTitle || locationId).toUpperCase();
          return (
            <>
              {activeSec ? (
                <Text style={styles.stationKicker}>
                  {stationLabel} · SECTION
                </Text>
              ) : null}
              <Text style={styles.locationTitle}>
                {(topTitle || '').toUpperCase()}
              </Text>
              {topDesc ? (
                <Text style={styles.locationIntro}>{topDesc}</Text>
              ) : null}
            </>
          );
        })()}
        <Animated.View style={[styles.headerRule, headerRuleAnim]} />
      </View>

      <View
        style={styles.tabsWrapper}
        onLayout={e => {
          const w = e.nativeEvent.layout.width;
          if (w > 0) {
            tabsViewportWidthRef.current = w;
            ensureActiveTabVisible(selectedSectionId);
          }
        }}>
        <ScrollView
          ref={tabsScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={w => {
            if (w > 0) {
              tabsContentWidthRef.current = w;
              ensureActiveTabVisible(selectedSectionId);
            }
          }}
          contentContainerStyle={styles.tabsContent}>
          {sections.map(section => {
            const isActive = section._id === selectedSectionId;
            return (
              <View
                key={section._id}
                onLayout={e => {
                  const {x, width} = e.nativeEvent.layout;
                  tabLayoutsRef.current[section._id] = {x, width};
                  if (section._id === selectedSectionId) {
                    ensureActiveTabVisible(section._id);
                  }
                }}>
                <AnimaxxingPressable
                  onPress={() => handleSectionPillPress(section._id)}
                  reduceMotion={reduceMotion}
                  style={[styles.tabPill, isActive && styles.tabPillActive]}>
                  <Text
                    style={[
                      styles.tabLabel,
                      isActive && styles.tabLabelActive,
                    ]}>
                    {(section.title || '').toUpperCase()}
                  </Text>
                </AnimaxxingPressable>
              </View>
            );
          })}
        </ScrollView>
      </View>

      <Animated.View
        onLayout={e => {
          const h = e.nativeEvent.layout.height;
          if (h > 0) {
            listViewportHeightRef.current = h;
          }
        }}
        style={[
          styles.listWrap,
          {
            opacity: sectionAnim,
            transform: [
              {
                translateY: sectionAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [8, 0],
                }),
              },
            ],
          },
        ]}>
        <FlatList
          ref={flatListRef}
          data={displayedPoints}
          keyExtractor={item => item._id}
          renderItem={renderInfoPoint}
          initialNumToRender={5}
          maxToRenderPerBatch={4}
          windowSize={5}
          updateCellsBatchingPeriod={40}
          removeClippedSubviews={Platform.OS === 'android'}
          onScrollBeginDrag={() => {
            manualScrollPauseUntilRef.current = Date.now() + 4500;
          }}
          onScrollToIndexFailed={({index}) => {
            setTimeout(() => {
              flatListRef.current?.scrollToIndex({
                index,
                viewPosition: 0.25,
                animated: true,
              });
            }, 150);
          }}
          style={[
            styles.list,
            Platform.select({
              web: {overflowY: 'scroll'} as unknown as ViewStyle,
              default: undefined,
            }),
          ]}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={true}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                No information points available for this section yet.
              </Text>
            </View>
          }
        />
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  headerCard: {
    flexShrink: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderColor: 'rgba(11, 31, 58, 0.14)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginBottom: spacing.sm,
  },
  stationKicker: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
    marginBottom: 2,
  },
  locationTitle: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 22,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  locationIntro: {
    color: '#334155',
    fontFamily: typography.fontSans,
    fontSize: 14,
    lineHeight: 20,
  },
  headerRule: {
    height: 1.5,
    width: '100%',
    backgroundColor: 'rgba(180, 83, 9, 0.45)',
    marginTop: 8,
  },
  tabsWrapper: {
    marginBottom: spacing.sm,
    minHeight: 42,
  },
  tabsContent: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.md,
  },
  tabPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderColor: 'rgba(11, 31, 58, 0.18)',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: '#0B3D91',
    borderColor: '#0B3D91',
  },
  tabLabel: {
    color: '#1E293B',
    fontFamily: typography.fontSansMedium,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  tabLabelActive: {
    color: '#FFFFFF',
  },
  listWrap: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  list: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderColor: 'rgba(11, 31, 58, 0.14)',
    borderWidth: 1,
    borderRadius: 6,
    padding: spacing.md,
  },
  cardSelected: {
    borderColor: '#0B3D91',
    borderWidth: 1.5,
  },
  cardPlaying: {
    borderColor: '#D97706',
    borderWidth: 1.5,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: typography.bodyLG,
    fontWeight: typography.fontWeightBold,
  },
  playButton: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButtonActive: {
    backgroundColor: '#D97706',
  },
  playButtonText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  cardBody: {
    color: '#1E293B',
    fontFamily: typography.fontSans,
    fontSize: typography.bodyMD,
    lineHeight: 25,
  },
  sentenceTextBlock: {
    width: '100%',
  },
  sentenceTextBlockActive: {
    width: undefined,
    flex: 1,
    minWidth: 0,
  },
  blockParagraphWrap: {
    marginBottom: 6,
  },
  blockHeadingWrap: {
    marginTop: 6,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(11, 31, 58, 0.12)',
    paddingBottom: 2,
  },
  blockHeadingText: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 17,
    fontWeight: typography.fontWeightBold,
    lineHeight: 24,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 6,
    marginBottom: 4,
  },
  listMarker: {
    width: 22,
    color: '#D97706',
    fontFamily: typography.fontSans,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
    lineHeight: 25,
  },
  listMarkerActive: {
    color: '#B45309',
  },
  listBody: {
    flex: 1,
    minWidth: 0,
  },
  sentencesWrap: {
    gap: 4,
  },
  sentenceRow: {
    borderRadius: 4,
    paddingVertical: 1,
  },
  sentenceDotWrap: {
    marginTop: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sentenceHighlighted: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(29, 95, 209, 0.12)',
    borderLeftWidth: 3,
    borderLeftColor: '#1D5FD1',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  listSentenceHighlighted: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(217, 119, 6, 0.15)',
    borderLeftWidth: 3,
    borderLeftColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sentenceHighlightedText: {
    color: '#0B1F3A',
    fontWeight: typography.fontWeightSemibold,
  },
  linkedPhraseText: {
    backgroundColor: 'rgba(245, 158, 11, 0.24)',
    color: '#9A3412',
    fontWeight: typography.fontWeightBold,
    textDecorationLine: 'underline',
  },
  blockTableWrap: {
    marginVertical: 6,
  },
  tableWrap: {
    width: '100%',
    borderWidth: 1,
    borderColor: 'rgba(11, 31, 58, 0.22)',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  tableWrapWide: {
    minWidth: 520,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(11, 31, 58, 0.14)',
  },
  tableHeaderRow: {
    backgroundColor: 'rgba(11, 61, 145, 0.09)',
  },
  tableAltRow: {
    backgroundColor: 'rgba(248, 250, 252, 0.85)',
  },
  tableLastRow: {
    borderBottomWidth: 0,
  },
  tableRowHighlighted: {
    backgroundColor: 'rgba(29, 95, 209, 0.14)',
    borderLeftWidth: 3,
    borderLeftColor: '#1D5FD1',
  },
  tableRowDotWrap: {
    paddingLeft: 8,
    paddingRight: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tableCell: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
    minWidth: 68,
  },
  tableCellBorderRight: {
    borderRightWidth: 1,
    borderRightColor: 'rgba(11, 31, 58, 0.14)',
  },
  tableCellText: {
    color: '#1E293B',
    fontFamily: typography.fontSans,
    fontSize: typography.bodySM,
    lineHeight: 20,
  },
  tableHeaderCellText: {
    color: '#0B1F3A',
    fontWeight: typography.fontWeightBold,
  },
  emptyBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderColor: 'rgba(11, 31, 58, 0.16)',
    borderWidth: 1,
    borderRadius: 6,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    color: '#475569',
    fontSize: typography.bodyMD,
  },
});

export default ContentPanel;

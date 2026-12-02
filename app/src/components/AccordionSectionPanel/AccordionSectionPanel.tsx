import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Image,
  LayoutAnimation,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  UIManager,
  View,
  ViewStyle,
} from 'react-native';
import {getSectionImage} from '../../services/db/realmQueries';
import {
  ImageItem,
  InfoPoint,
  Section,
  useContentStore,
} from '../../store/contentStore';
import {
  AnimaxxingPressable,
  useReduceMotion,
} from '../../theme/motion';
import {spacing} from '../../theme/spacing';
import {typography} from '../../theme/typography';
import {
  InlineStyleRun,
  RichBlock,
  parseRichBlocks,
} from '../../utils/richTextParser';
import {findPhraseRange} from '../../utils/phraseMatch';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface AccordionSectionPanelProps {
  locationId: string;
  locationTitle?: string;
  locationIntro?: string;
  sections: Section[];
  infoPoints: InfoPoint[];
  images: Record<string, ImageItem[]>;
  selectedSectionId: string | null;
  onSectionChange: (sectionId: string) => void;
  onImagePress?: (images: ImageItem[], index: number) => void;
}

function normalizeImageUri(localPath: string): string {
  if (
    localPath.startsWith('file://') ||
    localPath.startsWith('content://') ||
    localPath.startsWith('http://') ||
    localPath.startsWith('https://') ||
    localPath.startsWith('data:') ||
    localPath.startsWith('blob:')
  ) {
    return localPath;
  }
  return `file://${localPath}`;
}

const AccordionSectionPanel: React.FC<AccordionSectionPanelProps> = ({
  locationId,
  locationTitle,
  locationIntro,
  sections,
  infoPoints,
  images,
  selectedSectionId,
  onSectionChange,
  onImagePress,
}) => {
  const reduceMotion = useReduceMotion();
  const contentRevision = useContentStore(state => state.contentRevision);
  const [failedCoverUri, setFailedCoverUri] = useState<string | null>(null);
  const tabsScrollRef = useRef<ScrollView | null>(null);
  const tabsViewportWidthRef = useRef(0);
  const tabsContentWidthRef = useRef(0);
  const tabLayoutsRef = useRef<Record<string, {x: number; width: number}>>({});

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

  const displayedPoints = useMemo(
    () =>
      selectedSectionId
        ? infoPoints.filter(ip => ip.sectionId === selectedSectionId)
        : infoPoints,
    [infoPoints, selectedSectionId],
  );

  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const firstId = displayedPoints[0]?._id;
    setExpandedMap(firstId ? {[firstId]: true} : {});
  }, [selectedSectionId, displayedPoints]);

  const activeSec =
    sections.find(s => s._id === selectedSectionId) || sections[0] || null;
  const topTitle =
    activeSec?.title || locationTitle || locationId.toUpperCase();
  const topDesc =
    (activeSec?.description || '').trim() || (locationIntro || '').trim();
  const stationLabel = (locationTitle || locationId).toUpperCase();

  const coverSecId = activeSec?._id ?? selectedSectionId;
  let activeSectionCoverUri: string | null = null;
  if (coverSecId && contentRevision >= 0) {
    try {
      const cover = getSectionImage(coverSecId);
      activeSectionCoverUri = cover?.localPath
        ? normalizeImageUri(cover.localPath)
        : null;
    } catch {
      activeSectionCoverUri = null;
    }
  }
  const coverImage = activeSectionCoverUri;

  const allExpanded =
    displayedPoints.length > 0 &&
    displayedPoints.every(pt => Boolean(expandedMap[pt._id]));

  const toggleItem = (id: string) => {
    if (!reduceMotion) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setExpandedMap(prev => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const toggleExpandAll = () => {
    if (!reduceMotion) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    if (allExpanded) {
      setExpandedMap({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const pt of displayedPoints) {
      next[pt._id] = true;
    }
    setExpandedMap(next);
  };

  const renderStyledRuns = (
    runs: InlineStyleRun[],
    baseStyle?: TextStyle,
  ): React.ReactNode => {
    return runs.map((run, idx) => {
      if (!run.bold && !run.italic && !run.underline) {
        return run.text;
      }
      return (
        <Text
          key={`acc_run_${idx}`}
          style={{
            fontWeight: run.bold
              ? typography.fontWeightBold
              : baseStyle?.fontWeight,
            fontStyle: run.italic ? 'italic' : undefined,
            textDecorationLine: run.underline ? 'underline' : undefined,
          }}>
          {run.text}
        </Text>
      );
    });
  };

  const renderRunSlice = (
    runs: InlineStyleRun[],
    sliceStart: number,
    sliceEnd: number,
    baseStyle: TextStyle | undefined,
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
      const piece = run.text.slice(
        Math.max(0, sliceStart - rStart),
        Math.min(run.text.length, sliceEnd - rStart),
      );
      if (!piece) {
        return;
      }
      if (run.bold || run.italic || run.underline) {
        nodes.push(
          <Text
            key={`${keyPrefix}_r${rIdx}`}
            style={{
              fontWeight: run.bold
                ? typography.fontWeightBold
                : baseStyle?.fontWeight,
              fontStyle: run.italic ? 'italic' : undefined,
              textDecorationLine: run.underline ? 'underline' : undefined,
            }}>
            {piece}
          </Text>,
        );
      } else {
        nodes.push(piece);
      }
    });
    return nodes;
  };

  const renderHighlightedText = (
    runs: InlineStyleRun[],
    fullText: string,
    itemImages: ImageItem[],
    baseStyle: TextStyle | undefined,
    keyPrefix: string,
  ): React.ReactNode => {
    const matches: Array<{start: number; end: number; image: ImageItem}> = [];
    for (const im of itemImages) {
      const raw = (im.linkedPhrase || '').trim();
      if (raw.length < 2) {
        continue;
      }
      const range = findPhraseRange(fullText, raw);
      if (range) {
        matches.push({start: range.start, end: range.end, image: im});
      }
    }
    if (matches.length === 0) {
      return <>{renderStyledRuns(runs, baseStyle)}</>;
    }

    matches.sort((a, b) => a.start - b.start);
    const merged: typeof matches = [];
    for (const m of matches) {
      if (merged.length === 0 || m.start >= merged[merged.length - 1].end) {
        merged.push(m);
      }
    }

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    merged.forEach((m, i) => {
      if (m.start > cursor) {
        parts.push(
          ...renderRunSlice(
            runs,
            cursor,
            m.start,
            baseStyle,
            `${keyPrefix}_pre${i}`,
          ),
        );
      }
      const snippet = fullText.slice(m.start, m.end);
      parts.push(
        <Text
          key={`${keyPrefix}_hl_${i}`}
          style={styles.linkedPhraseText}
          accessibilityRole="link"
          accessibilityLabel={`View image for ${snippet}`}
          onPress={e => {
            (e as unknown as {stopPropagation?: () => void})?.stopPropagation?.();
            onImagePress?.([m.image], 0);
          }}>
          {renderRunSlice(
            runs,
            m.start,
            m.end,
            baseStyle,
            `${keyPrefix}_hl${i}`,
          )}
        </Text>,
      );
      cursor = m.end;
    });
    if (cursor < fullText.length) {
      parts.push(
        ...renderRunSlice(
          runs,
          cursor,
          fullText.length,
          baseStyle,
          `${keyPrefix}_tail`,
        ),
      );
    }
    return <>{parts}</>;
  };

  const renderBlockText = (
    block: RichBlock,
    itemImages: ImageItem[],
    baseStyle: TextStyle | undefined,
    keyPrefix: string,
  ): React.ReactNode => {
    if (block.sentences && block.sentences.length > 0) {
      const nodes: React.ReactNode[] = [];
      block.sentences.forEach((seg, si) => {
        if (si > 0) {
          nodes.push(' ');
        }
        nodes.push(
          <React.Fragment key={`${keyPrefix}_sent_${si}`}>
            {renderHighlightedText(
              seg.runs,
              seg.text,
              itemImages,
              baseStyle,
              `${keyPrefix}_s${si}`,
            )}
          </React.Fragment>,
        );
      });
      return nodes;
    }
    return renderHighlightedText(
      block.runs,
      block.plainText,
      itemImages,
      baseStyle,
      keyPrefix,
    );
  };

  const renderRichBody = (point: InfoPoint) => {
    const blocks: RichBlock[] = parseRichBlocks(point.bodyHtml, point.body);
    const itemImages = images[point._id] ?? [];
    return blocks.map((block, bIdx) => {
      const isHeading = block.type === 'heading';
      const isList = block.type === 'bullet' || block.type === 'numbered';
      const alignStyle: TextStyle | undefined =
        block.align === 'center'
          ? {textAlign: 'center'}
          : block.align === 'right'
            ? {textAlign: 'right'}
            : undefined;

      if (isList) {
        return (
          <View key={`acc_blk_${bIdx}`} style={styles.listRow}>
            <Text style={styles.listMarker}>
              {block.type === 'numbered' ? `${block.listIndex ?? 1}.` : '•'}
            </Text>
            <View style={styles.listContent}>
              <Text style={[styles.bodyText, alignStyle]}>
                {renderBlockText(block, itemImages, undefined, `blk_${bIdx}`)}
              </Text>
            </View>
          </View>
        );
      }

      return (
        <View
          key={`acc_blk_${bIdx}`}
          style={isHeading ? styles.headingBlock : styles.paragraphBlock}>
          <Text
            style={[
              styles.bodyText,
              isHeading && styles.headingText,
              alignStyle,
            ]}>
            {renderBlockText(
              block,
              itemImages,
              isHeading ? styles.headingText : undefined,
              `blk_${bIdx}`,
            )}
          </Text>
        </View>
      );
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        {coverImage && failedCoverUri !== coverImage ? (
          <Image
            source={{uri: coverImage}}
            onError={() => setFailedCoverUri(coverImage)}
            style={styles.headerCoverImage}
            resizeMode="cover"
          />
        ) : null}
        <View style={styles.headerTopRow}>
          <View style={styles.headerTextCol}>
            {activeSec ? (
              <Text style={styles.stationKicker}>
                {stationLabel} · SECTION
              </Text>
            ) : null}
            <Text style={styles.locationTitle}>{topTitle}</Text>
            {topDesc ? (
              <Text style={styles.locationIntro}>{topDesc}</Text>
            ) : null}
          </View>
          {displayedPoints.length > 1 ? (
            <TouchableOpacity
              onPress={toggleExpandAll}
              activeOpacity={0.8}
              style={styles.expandAllBtn}
              accessibilityRole="button"
              accessibilityLabel={
                allExpanded
                  ? 'Collapse all accordion items'
                  : 'Expand all accordion items'
              }>
              <Text style={styles.expandAllText}>
                {allExpanded ? 'COLLAPSE ALL' : 'EXPAND ALL'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.headerRule} />
      </View>

      {sections.length > 1 ? (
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
                    onPress={() => onSectionChange(section._id)}
                    reduceMotion={reduceMotion}
                    style={[styles.tabPill, isActive && styles.tabPillActive]}>
                    <Text
                      style={[
                        styles.tabLabel,
                        isActive && styles.tabLabelActive,
                      ]}>
                      {section.title}
                    </Text>
                  </AnimaxxingPressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <ScrollView
        style={[
          styles.scrollArea,
          Platform.select({
            web: {overflowY: 'scroll'} as unknown as ViewStyle,
            default: undefined,
          }),
        ]}
        contentContainerStyle={styles.accordionListContent}
        showsVerticalScrollIndicator={true}>
        {displayedPoints.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No accordion items added to this section yet.
            </Text>
          </View>
        ) : (
          displayedPoints.map((pt, idx) => {
            const isOpen = Boolean(expandedMap[pt._id]);
            const itemImages = images[pt._id] ?? [];
            return (
              <View
                key={pt._id}
                style={[
                  styles.accordionCard,
                  isOpen && styles.accordionCardOpen,
                ]}>
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => toggleItem(pt._id)}
                  style={[
                    styles.accordionHeader,
                    isOpen && styles.accordionHeaderOpen,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{expanded: isOpen}}
                  accessibilityLabel={`${pt.title}, ${isOpen ? 'expanded' : 'collapsed'}`}>
                  <View style={styles.numBadge}>
                    <Text style={styles.numBadgeText}>
                      {String(idx + 1).padStart(2, '0')}
                    </Text>
                  </View>
                  <Text style={styles.accordionTitle} numberOfLines={2}>
                    {pt.title}
                  </Text>
                  <View
                    style={[
                      styles.chevronPill,
                      isOpen && styles.chevronPillOpen,
                    ]}>
                    <Text
                      style={[
                        styles.chevronText,
                        isOpen && styles.chevronTextOpen,
                      ]}>
                      {isOpen ? '▾' : '▸'}
                    </Text>
                  </View>
                </TouchableOpacity>

                {isOpen ? (
                  <View style={styles.accordionBody}>
                    <View style={styles.richBodyWrap}>{renderRichBody(pt)}</View>
                    {itemImages.length > 0 ? (
                      <View style={styles.imagesRow}>
                        {itemImages.map((img, imgIdx) => (
                          <TouchableOpacity
                            key={img._id}
                            style={styles.imageCard}
                            activeOpacity={0.85}
                            onPress={() => onImagePress?.(itemImages, imgIdx)}
                            accessibilityRole="button"
                            accessibilityLabel={`Open image${
                              img.caption ? `: ${img.caption}` : ''
                            }`}>
                            <Image
                              source={{uri: normalizeImageUri(img.localPath)}}
                              style={styles.cardImage}
                              resizeMode="contain"
                            />
                            {img.caption ? (
                              <Text style={styles.imageCaption} numberOfLines={2}>
                                {img.caption}
                              </Text>
                            ) : null}
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  headerCard: {
    flexShrink: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderColor: 'rgba(11, 31, 58, 0.16)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    marginBottom: spacing.sm,
  },
  headerCoverImage: {
    width: '100%',
    height: 160,
    borderRadius: 4,
    marginBottom: 10,
    backgroundColor: '#0B1F3A',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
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
  expandAllBtn: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  expandAllText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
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
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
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
  scrollArea: {
    flex: 1,
    minHeight: 0,
  },
  accordionListContent: {
    gap: spacing.sm,
    paddingBottom: spacing.xl,
  },
  accordionCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderColor: 'rgba(11, 31, 58, 0.16)',
    borderWidth: 1,
    borderRadius: 8,
    overflow: 'hidden',
  },
  accordionCardOpen: {
    borderColor: '#0B3D91',
    borderWidth: 1.5,
    shadowColor: '#0B1F3A',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    backgroundColor: 'rgba(248, 250, 252, 0.9)',
  },
  accordionHeaderOpen: {
    backgroundColor: 'rgba(11, 61, 145, 0.06)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(11, 31, 58, 0.12)',
  },
  numBadge: {
    minWidth: 34,
    height: 30,
    borderRadius: 5,
    backgroundColor: '#0B3D91',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  numBadgeText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  accordionTitle: {
    flex: 1,
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
    lineHeight: 23,
  },
  chevronPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(11, 31, 58, 0.2)',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronPillOpen: {
    backgroundColor: '#D97706',
    borderColor: '#D97706',
  },
  chevronText: {
    color: '#0B1F3A',
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
  },
  chevronTextOpen: {
    color: '#FFFFFF',
  },
  accordionBody: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  richBodyWrap: {
    gap: 6,
  },
  paragraphBlock: {
    marginBottom: 4,
  },
  headingBlock: {
    marginTop: 6,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(11, 31, 58, 0.12)',
    paddingBottom: 2,
  },
  bodyText: {
    color: '#1E293B',
    fontFamily: typography.fontSans,
    fontSize: 16,
    lineHeight: 26,
  },
  linkedPhraseText: {
    backgroundColor: 'rgba(245, 158, 11, 0.24)',
    color: '#9A3412',
    fontWeight: typography.fontWeightBold,
    textDecorationLine: 'underline',
  },
  headingText: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
    lineHeight: 25,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 8,
    marginBottom: 4,
  },
  listMarker: {
    width: 24,
    color: '#0B3D91',
    fontFamily: typography.fontSans,
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
    lineHeight: 26,
  },
  listContent: {
    flex: 1,
    minWidth: 0,
  },
  imagesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: 4,
  },
  imageCard: {
    width: 320,
    maxWidth: '100%',
    backgroundColor: '#0B1F3A',
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(11, 31, 58, 0.25)',
  },
  cardImage: {
    width: '100%',
    height: 190,
  },
  imageCaption: {
    backgroundColor: '#FFFFFF',
    color: '#334155',
    fontFamily: typography.fontSans,
    fontSize: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(11, 31, 58, 0.12)',
  },
  emptyBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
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

export default AccordionSectionPanel;

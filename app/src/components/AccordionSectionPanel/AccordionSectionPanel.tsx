import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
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
import {
  ImageItem,
  InfoPoint,
  Section,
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

const AccordionSectionPanel: React.FC<AccordionSectionPanelProps> = ({
  locationId,
  locationTitle,
  locationIntro,
  sections,
  infoPoints,
  selectedSectionId,
  onSectionChange,
}) => {
  const reduceMotion = useReduceMotion();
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
    uppercase = false,
  ): React.ReactNode => {
    return runs.map((run, idx) => {
      const displayText = uppercase ? run.text.toUpperCase() : run.text;
      if (!run.bold && !run.italic && !run.underline) {
        return displayText;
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
          {displayText}
        </Text>
      );
    });
  };

  const renderBlockText = (
    block: RichBlock,
    baseStyle: TextStyle | undefined,
    keyPrefix: string,
    uppercase = false,
  ): React.ReactNode => {
    if (block.sentences && block.sentences.length > 0) {
      const nodes: React.ReactNode[] = [];
      block.sentences.forEach((seg, si) => {
        if (si > 0) {
          nodes.push(' ');
        }
        nodes.push(
          <React.Fragment key={`${keyPrefix}_sent_${si}`}>
            {renderStyledRuns(seg.runs, baseStyle, uppercase)}
          </React.Fragment>,
        );
      });
      return nodes;
    }
    return renderStyledRuns(block.runs, baseStyle, uppercase);
  };

  const renderRichBody = (point: InfoPoint) => {
    const blocks: RichBlock[] = parseRichBlocks(point.bodyHtml, point.body);
    return blocks.map((block, bIdx) => {
      const isHeading = block.type === 'heading';
      const isList = block.type === 'bullet' || block.type === 'numbered';
      const alignStyle: TextStyle | undefined =
        block.align === 'center'
          ? {textAlign: 'center'}
          : block.align === 'right'
            ? {textAlign: 'right'}
            : undefined;

      if (block.type === 'table' && block.tableRows && block.tableRows.length > 0) {
        const maxCols = Math.max(
          1,
          ...block.tableRows.map(r =>
            r.cells.reduce((acc, c) => acc + (c.colSpan || 1), 0),
          ),
        );
        const needsHorizontalScroll = maxCols > 4;
        const tableNode = (
          <View
            style={[
              styles.tableWrap,
              needsHorizontalScroll && styles.tableWrapWide,
            ]}>
            {block.tableRows.map((row, rIdx) => (
              <View
                key={`acc_tbl_r_${rIdx}`}
                style={[
                  styles.tableRow,
                  row.isHeader && styles.tableHeaderRow,
                  rIdx % 2 === 1 && !row.isHeader && styles.tableAltRow,
                  rIdx === block.tableRows!.length - 1 && styles.tableLastRow,
                ]}>
                {row.cells.map((cell, cIdx) => {
                  const alignStyle: TextStyle | undefined =
                    cell.align === 'center'
                      ? {textAlign: 'center'}
                      : cell.align === 'right'
                        ? {textAlign: 'right'}
                        : undefined;
                  return (
                    <View
                      key={`acc_tbl_c_${cIdx}`}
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
                        ]}>
                        {renderStyledRuns(
                          cell.runs,
                          row.isHeader ? styles.tableHeaderCellText : undefined,
                        )}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        );
        return (
          <View key={`acc_blk_${bIdx}`} style={styles.tableOuterWrap}>
            {needsHorizontalScroll ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                {tableNode}
              </ScrollView>
            ) : (
              tableNode
            )}
          </View>
        );
      }

      if (isList) {
        return (
          <View key={`acc_blk_${bIdx}`} style={styles.listRow}>
            <Text style={styles.listMarker}>
              {block.type === 'numbered' ? `${block.listIndex ?? 1}.` : '•'}
            </Text>
            <View style={styles.listContent}>
              <Text style={[styles.bodyText, alignStyle]}>
                {renderBlockText(block, undefined, `blk_${bIdx}`)}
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
              isHeading ? styles.headingText : undefined,
              `blk_${bIdx}`,
              isHeading,
            )}
          </Text>
        </View>
      );
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerTextCol}>
            {activeSec ? (
              <Text style={styles.stationKicker}>
                {stationLabel} · SECTION
              </Text>
            ) : null}
            <Text style={styles.locationTitle}>{(topTitle || '').toUpperCase()}</Text>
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
                      {(section.title || '').toUpperCase()}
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
                    {(pt.title || '').toUpperCase()}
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
    color: '#D97706',
    fontFamily: typography.fontSans,
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
    lineHeight: 26,
  },
  listContent: {
    flex: 1,
    minWidth: 0,
  },
  tableOuterWrap: {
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
    fontSize: 15,
    lineHeight: 22,
  },
  tableHeaderCellText: {
    color: '#0B1F3A',
    fontWeight: typography.fontWeightBold,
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

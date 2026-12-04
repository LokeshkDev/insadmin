import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Image,
  ImageBackground,
  InteractionManager,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {useFocusEffect, useIsFocused} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import {openRealm} from '../services/db/realmConfig';
import {
  getEffectiveSectionMainImagePath,
  getInfoPoints,
  getLocations,
  getSections,
  seedInitialData,
} from '../services/db/realmQueries';
import {ttsService} from '../services/tts/ttsService';
import {Location, Section, useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {
  AnimaxxingPressable,
  PingBeacon,
  SlowBumpCard,
  useReduceMotion,
  useRiseIn,
  useSweepRule,
} from '../theme/motion';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';
import {normalizeImageUri, prefetchImageBatch} from '../utils/imageCache';

type Props = StackScreenProps<VisitorStackParamList, 'Home'>;

const RAJALI_CREST = require('../assets/ins-rajali.png');
const HOME_BG = require('../assets/bg_home.jpg');
const SECTION_FALLBACK = require('../assets/aircraft.png');

const USE_NATIVE_DRIVER = true;
const Easing = {
  ease: (value: number) => value,
  inOut: (_ease: (value: number) => number) => (value: number) => value,
};

interface SectionCardData {
  section: Section;
  imagePath: string | null;
  infoPointCount: number;
}

interface LocationSectionGroup {
  location: Location;
  cards: SectionCardData[];
}

function buildSectionCardData(section: Section): SectionCardData {
  const points = getInfoPoints(section._id);
  const resolved = getEffectiveSectionMainImagePath(section._id);

  return {
    section,
    imagePath: resolved.localPath,
    infoPointCount: points.length,
  };
}

const HomeScreen: React.FC<Props> = ({navigation, route}) => {
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const setSelectedLocation = useContentStore(
    state => state.setSelectedLocation,
  );
  const setSelectedSection = useContentStore(
    state => state.setSelectedSection,
  );
  const contentRevision = useContentStore(state => state.contentRevision);

  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedHomeLocId, setSelectedHomeLocId] = useState<string | null>(
    null,
  );
  const [sectionCards, setSectionCards] = useState<SectionCardData[]>([]);
  const [allGroups, setAllGroups] = useState<LocationSectionGroup[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [showScrollHint, setShowScrollHint] = useState(false);
  const scrollHintBlink = useRef(new Animated.Value(1)).current;
  const scrollHintBob = useRef(new Animated.Value(0)).current;
  const isFocused = useIsFocused();
  const scrollRef = useRef<ScrollView>(null);
  const reduceMotion = useReduceMotion();
  const topBarStyle = useRiseIn({
    delay: 20,
    duration: 420,
    distance: -14,
    reduceMotion,
  });
  const headerRuleStyle = useSweepRule({
    delay: 140,
    duration: 500,
    reduceMotion,
    triggerKey: selectedHomeLocId || 'none',
  });

  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const welcomePendingRef = useRef(Boolean(route.params?.autoPlayWelcome));

  const loadSectionCardsForLocation = useCallback((locId: string | null) => {
    if (!locId) {
      setSectionCards([]);
      return;
    }
    try {
      setSectionCards(getSections(locId).map(buildSectionCardData));
    } catch {
      setSectionCards([]);
    }
  }, []);

  const loadAllGroups = useCallback((activeLocId: string | null) => {
    try {
      const groups: LocationSectionGroup[] = [];
      for (const location of getLocations()) {
        if (location._id === activeLocId) {
          continue;
        }
        const cards = getSections(location._id).map(buildSectionCardData);
        if (cards.length > 0) {
          groups.push({location, cards});
        }
      }
      setAllGroups(groups);
    } catch {
      setAllGroups([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setShowAll(false);
      scrollRef.current?.scrollTo({y: 0, animated: false});

      // Synchronously refresh from already-open Realm so cards render immediately on return
      try {
        const fastLocs = getLocations();
        if (fastLocs.length > 0) {
          setLocations(fastLocs);
          const resolvedFast = fastLocs.find(l => l._id === assignedLocation);
          const fastLocId = resolvedFast ? resolvedFast._id : fastLocs[0]._id;
          setSelectedHomeLocId(fastLocId);
          loadSectionCardsForLocation(fastLocId);
        }
      } catch {
        // Realm not opened yet on cold launch; async initHome below will populate
      }

      const initHome = async () => {
        try {
          await openRealm();
          seedInitialData();
          await ttsService.init();
          const allLocs = getLocations();
          if (!active) {
            return;
          }
          setLocations(allLocs);

          const resolvedAssigned = allLocs.find(
            l => l._id === assignedLocation,
          );
          const initialLocId = resolvedAssigned
            ? resolvedAssigned._id
            : allLocs[0]?._id ?? null;
          setSelectedHomeLocId(initialLocId);
          loadSectionCardsForLocation(initialLocId);

          if (welcomePendingRef.current) {
            welcomePendingRef.current = false;
            navigation.setParams({autoPlayWelcome: undefined});
            ttsService.playWelcome().catch(() => undefined);
          }
        } catch {
          // Keep UI functional even if DB or audio fails
        }
      };

      initHome();

      return () => {
        active = false;
        ttsService.stopWelcome();
      };
    }, [
      assignedLocation,
      loadAllGroups,
      loadSectionCardsForLocation,
      navigation,
    ]),
  );

  useEffect(() => {
    if (!showScrollHint || reduceMotion) {
      scrollHintBlink.setValue(1);
      scrollHintBob.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scrollHintBlink, {
            toValue: 0.28,
            duration: 520,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(scrollHintBob, {
            toValue: 7,
            duration: 520,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.parallel([
          Animated.timing(scrollHintBlink, {
            toValue: 1,
            duration: 520,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(scrollHintBob, {
            toValue: 0,
            duration: 520,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, scrollHintBlink, scrollHintBob, showScrollHint]);

  const handleToggleShowAll = () => {
    setShowAll(prev => {
      const next = !prev;
      setShowScrollHint(next);
      if (!next) {
        scrollRef.current?.scrollTo({y: 0, animated: true});
      }
      return next;
    });
  };

  const handleScrollDownHintPress = () => {
    scrollRef.current?.scrollTo({y: 360, animated: true});
    setShowScrollHint(false);
  };

  useEffect(() => {
    if (selectedHomeLocId) {
      loadSectionCardsForLocation(selectedHomeLocId);
      const task = InteractionManager.runAfterInteractions(() => {
        loadAllGroups(selectedHomeLocId);
      });
      return () => task.cancel();
    } else {
      setSectionCards([]);
      setAllGroups([]);
    }
  }, [
    contentRevision,
    selectedHomeLocId,
    loadAllGroups,
    loadSectionCardsForLocation,
  ]);

  useEffect(() => {
    if (sectionCards.length === 0) {
      return;
    }
    const coverUris = sectionCards
      .map(c => c.imagePath || '')
      .filter(Boolean);
    return prefetchImageBatch(coverUris, 2);
  }, [sectionCards]);

  const handleAdminSecret = () => {
    ttsService.stopWelcome();
    navigation.navigate('AdminLogin');
  };

  const handleLogoTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 800) {
      tapCountRef.current += 1;
    } else {
      tapCountRef.current = 1;
    }
    lastTapRef.current = now;
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      handleAdminSecret();
    }
  };

  const handleSectionCardPress = (
    card: SectionCardData,
    locationId: string,
  ) => {
    ttsService.stopWelcome();
    ttsService.stop();
    setSelectedLocation(locationId);
    setSelectedSection(card.section._id);
    navigation.navigate('Main', {
      locationId,
      sectionId: card.section._id,
    });
  };

  const locById = useMemo(
    () => new Map(locations.map(l => [l._id, l])),
    [locations],
  );
  const resolvedConfiguredLoc = assignedLocation
    ? locById.get(assignedLocation)
    : undefined;
  const activeStationObj = selectedHomeLocId
    ? locById.get(selectedHomeLocId)
    : undefined;

  const isCompactPortrait = windowWidth < 680;
  const colsPerRow = isCompactPortrait ? 2 : 4;
  const rowGap = spacing.md;
  const stageOuterWidth = Math.min(windowWidth - spacing.lg * 2, 1320);
  const rowInnerWidth = Math.max(280, stageOuterWidth - spacing.md * 2);
  const cardWidth = Math.min(
    310,
    Math.floor((rowInnerWidth - rowGap * (colsPerRow - 1)) / colsPerRow),
  );
  const cardHeight = Math.max(
    230,
    Math.min(305, Math.round(windowHeight * 0.37)),
  );

  const renderSectionCard = (
    card: SectionCardData,
    locationId: string,
    idx: number,
    isHereStation = false,
  ) => {
    const imagePath = card.imagePath;
    return (
      <View
        key={card.section._id}
        style={{width: cardWidth, height: cardHeight}}>
        <AnimaxxingPressable
          onPress={() => handleSectionCardPress(card, locationId)}
          reduceMotion={reduceMotion}
          accessibilityRole="button"
          accessibilityLabel={`Open section ${card.section.title}`}
          style={{width: cardWidth, height: cardHeight}}>
          <SlowBumpCard
            active={isFocused && isHereStation}
            delayMs={idx * 260}
            reduceMotion={reduceMotion}
            style={[
              styles.sectionCard,
              isHereStation && styles.hereSectionCard,
              {width: cardWidth, height: cardHeight},
            ]}>
            <View
              style={[
                styles.cardAccentStripe,
                isHereStation && styles.hereCardStripe,
              ]}
            />
            <View style={styles.cardMediaBox}>
              {imagePath ? (
                <Image
                  source={{uri: normalizeImageUri(imagePath)}}
                  style={styles.cardFullImage}
                  resizeMode="contain"
                  resizeMethod="resize"
                />
              ) : (
                <Image
                  source={SECTION_FALLBACK}
                  style={styles.cardFullImage}
                  resizeMode="contain"
                  resizeMethod="resize"
                />
              )}
            </View>

            <View style={styles.cardHairline} />

            <View style={styles.cardBottomBox}>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {(card.section.title || '').toUpperCase()}
              </Text>
              <View style={styles.cardActionButton}>
                <Text style={styles.cardActionButtonText}>EXHIBIT →</Text>
              </View>
            </View>
          </SlowBumpCard>
        </AnimaxxingPressable>
      </View>
    );
  };

  return (
    <ImageBackground
      source={HOME_BG}
      style={styles.container}
      resizeMode="cover"
      resizeMethod="resize">
      <View style={styles.whiteOverlay} pointerEvents="none" />

      <Animated.View style={[styles.topRow, topBarStyle]}>
        <TouchableOpacity
          onPress={handleLogoTap}
          onLongPress={handleAdminSecret}
          delayLongPress={1000}
          activeOpacity={0.85}
          style={styles.brandGroup}
          accessibilityRole="button"
          accessibilityLabel="312 Squadron Crest and INS Rajali Museum branding">
          <Image
            source={RAJALI_CREST}
            style={styles.crestImage}
            resizeMode="contain"
          />
          <View>
            <Text style={styles.brandSub}>TU 142M</Text>
            <Text style={styles.brandTitle}>WALKTHROUGH MUSEUM</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.topRight}>
          {resolvedConfiguredLoc ? (
            <View style={styles.stationPill}>
              <PingBeacon
                color="#F97316"
                size={10}
                reduceMotion={reduceMotion}
              />
              <Text style={styles.stationText}>
                YOU ARE HERE: {resolvedConfiguredLoc.title.toUpperCase()}
              </Text>
            </View>
          ) : (
            <TouchableOpacity
              onPress={handleAdminSecret}
              style={styles.unconfiguredPill}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Configured station not found. Open setup">
              <Text style={styles.unconfiguredText}>
                STATION NOT CONFIGURED · TAP FOR SETUP
              </Text>
            </TouchableOpacity>
          )}

          {Platform.OS === 'web' ? (
            <TouchableOpacity
              onPress={handleAdminSecret}
              style={styles.previewAdminChip}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Open admin panel in preview">
              <Text style={styles.previewAdminText}>ADMIN (PREVIEW)</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </Animated.View>

      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollBody}
        scrollEventThrottle={32}
        onScroll={e => {
          if (showScrollHint && e.nativeEvent.contentOffset.y > 40) {
            setShowScrollHint(false);
          }
        }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.sectionsStage}>
          {!resolvedConfiguredLoc && !selectedHomeLocId ? (
            <View style={styles.emptyStationCard}>
              <Text style={styles.emptyStationTitle}>
                Museum Station Setup Required
              </Text>
              <Text style={styles.emptyStationDesc}>
                No configured aircraft station matches this tablet. Open Admin
                Setup to assign a station and display its sections.
              </Text>
              <TouchableOpacity
                onPress={handleAdminSecret}
                style={styles.setupBtn}
                activeOpacity={0.85}>
                <Text style={styles.setupBtnText}>Open Station Setup</Text>
              </TouchableOpacity>
            </View>
          ) : sectionCards.length === 0 ? (
            <View style={styles.emptyStationCard}>
              <Text style={styles.emptyStationTitle}>
                {activeStationObj?.title || 'Selected Station'}
              </Text>
              <Text style={styles.emptyStationDesc}>
                No sections have been assigned to this station yet.
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.sectionsHeaderWrap}>
                <View style={styles.sectionsHeaderRow}>
                  <Text style={styles.sectionsHeading}>
                    {(activeStationObj?.title || 'Station').toUpperCase()} SECTIONS
                  </Text>
                </View>
                <Animated.View style={[styles.sectionsRule, headerRuleStyle]} />
              </View>

              <View style={styles.cardsRow}>
                {sectionCards.map((card, idx) =>
                  renderSectionCard(
                    card,
                    selectedHomeLocId as string,
                    idx,
                    Boolean(
                      resolvedConfiguredLoc &&
                        selectedHomeLocId === resolvedConfiguredLoc._id,
                    ),
                  ),
                )}
              </View>

              {showAll ? (
                <View style={styles.allGroupsWrap}>
                  {showScrollHint ? (
                    <Animated.View
                      style={[
                        styles.scrollHintAnimated,
                        {
                          opacity: scrollHintBlink,
                          transform: [{translateY: scrollHintBob}],
                        },
                      ]}>
                      <TouchableOpacity
                        onPress={handleScrollDownHintPress}
                        activeOpacity={0.82}
                        style={styles.scrollHintInlinePill}
                        accessibilityRole="button"
                        accessibilityLabel="Scroll down to view all locations inline">
                        <Text style={styles.scrollHintArrow}>⬇</Text>
                        <Text style={styles.scrollHintText}>
                          SCROLL DOWN TO VIEW ALL LOCATIONS
                        </Text>
                        <Text style={styles.scrollHintArrow}>⬇</Text>
                      </TouchableOpacity>
                    </Animated.View>
                  ) : null}
                  <Text style={styles.allGroupsHeading}>ALL LOCATIONS</Text>
                  {allGroups.map(group => (
                    <View
                      key={group.location._id}
                      style={styles.allGroupBlock}>
                      <Text style={styles.allGroupHeading}>
                        {group.location.title.toUpperCase()} SECTIONS
                      </Text>
                      <View style={styles.cardsRow}>
                        {group.cards.map((card, idx) =>
                          renderSectionCard(card, group.location._id, idx),
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>

      {sectionCards.length > 0 && allGroups.length > 0 ? (
        <View pointerEvents="box-none" style={styles.allFabWrap}>
          <AnimaxxingPressable
            onPress={handleToggleShowAll}
            reduceMotion={reduceMotion}
            accessibilityRole="button"
            accessibilityLabel={
              showAll
                ? 'Show only current station sections'
                : 'Show all locations and their sections'
            }
            style={[styles.allFab, showAll && styles.allFabActive]}>
            <View style={styles.allFabIcon}>
              <Text style={styles.allFabIconText}>▦</Text>
            </View>
            <Text style={styles.allFabText}>
              {showAll ? 'DEFAULT STATION' : 'ALL LOCATIONS'}
            </Text>
          </AnimaxxingPressable>
        </View>
      ) : null}

      {showAll && showScrollHint ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.scrollHintWrap,
            {
              opacity: scrollHintBlink,
              transform: [{translateY: scrollHintBob}],
            },
          ]}>
          <TouchableOpacity
            onPress={handleScrollDownHintPress}
            activeOpacity={0.82}
            style={styles.scrollHintPill}
            accessibilityRole="button"
            accessibilityLabel="Scroll down to view all locations">
            <Text style={styles.scrollHintText}>SCROLL DOWN FOR ALL LOCATIONS</Text>
            <Text style={styles.scrollHintArrow}>⬇</Text>
          </TouchableOpacity>
        </Animated.View>
      ) : null}
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    height: '100%',
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
    minHeight: 0,
    width: '100%',
  },
  whiteOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.74)',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.md,
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(11, 31, 58, 0.14)',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  crestImage: {
    width: 44,
    height: 54,
  },
  brandSub: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.6,
  },
  brandTitle: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderColor: '#F97316',
    borderWidth: 1.5,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  stationDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#F97316',
  },
  stationText: {
    color: '#0B1F3A',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
  },
  unconfiguredPill: {
    backgroundColor: 'rgba(220, 38, 38, 0.12)',
    borderColor: '#DC2626',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  unconfiguredText: {
    color: '#B91C1C',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
  },
  previewAdminChip: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  previewAdminText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  scrollBody: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    paddingBottom: 96,
    gap: spacing.md,
  },
  sectionsStage: {
    width: '100%',
    maxWidth: 1320,
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sectionsHeaderWrap: {
    width: '100%',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sectionsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs + 2,
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  sectionsRule: {
    height: 1.5,
    width: '100%',
    backgroundColor: 'rgba(11, 31, 58, 0.22)',
  },
  sectionsHeading: {
    color: '#0B1F3A',
    fontFamily: typography.fontMono,
    fontSize: 13,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 2.0,
    textAlign: 'center',
  },
  cardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'stretch',
    gap: spacing.md,
    width: '100%',
  },
  sectionCard: {
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(11, 31, 58, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    flexDirection: 'column',
    elevation: 4,
    shadowColor: '#0B1F3A',
    shadowOffset: {width: 0, height: 6},
    shadowOpacity: 0.1,
    shadowRadius: 12,
  },
  hereSectionCard: {
    borderWidth: 2,
    borderColor: '#F97316',
    elevation: 7,
    shadowColor: '#F97316',
    shadowOffset: {width: 0, height: 6},
    shadowOpacity: 0.22,
    shadowRadius: 14,
  },
  hereCardStripe: {
    backgroundColor: '#F97316',
    height: 4,
  },
  cardAccentStripe: {
    height: 3,
    width: '100%',
    backgroundColor: '#0B3D91',
  },
  cardMediaBox: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    overflow: 'hidden',
  },
  cardFullImage: {
    width: '100%',
    height: '100%',
  },
  cardHairline: {
    height: 1,
    backgroundColor: 'rgba(11, 31, 58, 0.14)',
  },
  cardBottomBox: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  cardTitle: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 15,
    fontWeight: typography.fontWeightBold,
    lineHeight: 20,
    textAlign: 'center',
  },
  cardActionButton: {
    width: '100%',
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardActionButtonText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
  allGroupsWrap: {
    width: '100%',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(11, 31, 58, 0.14)',
    gap: spacing.md,
  },
  allGroupsHeading: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.6,
  },
  allGroupBlock: {
    gap: spacing.sm,
  },
  allGroupHeading: {
    color: '#0B1F3A',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.3,
  },
  emptyStationCard: {
    paddingVertical: spacing.md,
    alignItems: 'center',
    gap: 8,
  },
  emptyStationTitle: {
    color: '#0B1F3A',
    fontSize: 15,
    fontWeight: typography.fontWeightBold,
  },
  emptyStationDesc: {
    color: '#475569',
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 520,
  },
  setupBtn: {
    marginTop: 4,
    backgroundColor: colors.accent,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  setupBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: typography.fontWeightBold,
  },
  scrollHintWrap: {
    position: 'absolute',
    bottom: 22,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    elevation: 50,
  },
  allFabWrap: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    zIndex: 60,
    elevation: 60,
  },
  allFab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 7,
    paddingRight: 16,
    paddingVertical: 7,
    borderRadius: 26,
    backgroundColor: 'rgba(11, 31, 58, 0.95)',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    shadowColor: '#0B1F3A',
    shadowOffset: {width: 0, height: 6},
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 10,
  },
  allFabActive: {
    backgroundColor: 'rgba(180, 83, 9, 0.96)',
  },
  allFabIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.7)',
  },
  allFabIconText: {
    color: '#FEF3C7',
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
  },
  allFabText: {
    color: '#FEF3C7',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
  scrollHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0B1F3A',
    borderColor: '#F59E0B',
    borderWidth: 2,
    borderRadius: 28,
    paddingHorizontal: 22,
    paddingVertical: 11,
    shadowColor: '#0B1F3A',
    shadowOffset: {width: 0, height: 6},
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 10,
  },
  scrollHintAnimated: {
    alignSelf: 'center',
  },
  scrollHintInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0B1F3A',
    borderColor: '#F59E0B',
    borderWidth: 2,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 9,
    marginBottom: 4,
  },
  scrollHintText: {
    color: '#FEF3C7',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.2,
  },
  scrollHintArrow: {
    color: '#F59E0B',
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
  },
});

export default HomeScreen;


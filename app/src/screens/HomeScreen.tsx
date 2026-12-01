import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Image,
  ImageBackground,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import {openRealm} from '../services/db/realmConfig';
import {
  getImages,
  getInfoPoints,
  getLocations,
  getSectionImage,
  getSections,
  seedInitialData,
} from '../services/db/realmQueries';
import {ttsService} from '../services/tts/ttsService';
import {Location, Section, useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {
  AnimaxxingPressable,
  MOTION_TOKENS,
  PingBeacon,
  SlowBumpCard,
  StaggerReveal,
  useReduceMotion,
  useRiseIn,
  useSweepRule,
} from '../theme/motion';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Home'>;

const RAJALI_CREST = require('../assets/ins-rajali.png');
const HOME_BG = require('../assets/bg_home.jpg');
const SECTION_FALLBACK = require('../assets/aircraft.png');

interface SectionCardData {
  section: Section;
  imagePath: string | null;
  infoPointCount: number;
}

interface LocationSectionGroup {
  location: Location;
  cards: SectionCardData[];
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

function buildSectionCardData(section: Section): SectionCardData {
  const points = getInfoPoints(section._id);
  let imagePath = getSectionImage(section._id)?.localPath || null;

  if (!imagePath) {
    for (const point of points) {
      const images = getImages(point._id);
      if (images.length > 0 && images[0].localPath) {
        imagePath = images[0].localPath;
        break;
      }
    }
  }

  return {
    section,
    imagePath,
    infoPointCount: points.length,
  };
}

const HomeScreen: React.FC<Props> = ({navigation, route}) => {
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const setSelectedLocation = useContentStore(
    state => state.setSelectedLocation,
  );

  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedHomeLocId, setSelectedHomeLocId] = useState<string | null>(
    null,
  );
  const [sectionCards, setSectionCards] = useState<SectionCardData[]>([]);
  const [allGroups, setAllGroups] = useState<LocationSectionGroup[]>([]);
  const [showAll, setShowAll] = useState(false);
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
  const stageEnterStyle = useRiseIn({
    duration: MOTION_TOKENS.duration.page,
    distance: MOTION_TOKENS.distance.component,
    reduceMotion,
    triggerKey: selectedHomeLocId || 'none',
  });

  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);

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
          const initialLocId = resolvedAssigned ? resolvedAssigned._id : null;
          setSelectedHomeLocId(initialLocId);
          loadSectionCardsForLocation(initialLocId);
          loadAllGroups(initialLocId);

          if (route.params?.autoPlayWelcome) {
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
      route.params?.autoPlayWelcome,
    ]),
  );

  useEffect(() => {
    if (selectedHomeLocId) {
      loadSectionCardsForLocation(selectedHomeLocId);
      loadAllGroups(selectedHomeLocId);
    } else {
      setSectionCards([]);
      setAllGroups([]);
    }
  }, [
    selectedHomeLocId,
    loadAllGroups,
    loadSectionCardsForLocation,
  ]);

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
    setSelectedLocation(locationId);
    ttsService.stopWelcome();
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

  const rowMaxWidth = Math.min(windowWidth - spacing.xl * 2, 1180);
  const cardWidth = Math.max(
    250,
    Math.min(365, Math.floor((rowMaxWidth - spacing.lg * 2) / 3)),
  );
  const cardHeight = Math.max(225, Math.min(305, Math.round(windowHeight * 0.36)));

  const renderSectionCard = (
    card: SectionCardData,
    locationId: string,
    idx: number,
    isHereStation = false,
  ) => {
    const imagePath = card.imagePath;
    const plateNo = String(idx + 1).padStart(2, '0');
    return (
      <StaggerReveal
        key={card.section._id}
        index={idx}
        baseDelay={110}
        stepMs={80}
        duration={440}
        distance={26}
        scaleFrom={0.93}
        reduceMotion={reduceMotion}
        triggerKey={`${locationId}_${showAll ? 'all' : 'cur'}`}>
        <AnimaxxingPressable
          onPress={() => handleSectionCardPress(card, locationId)}
          reduceMotion={reduceMotion}
          accessibilityRole="button"
          accessibilityLabel={`Open section ${card.section.title}`}
          style={{width: cardWidth, height: cardHeight}}>
          <SlowBumpCard
            active={isHereStation}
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
                  style={styles.cardBgImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.cardFallbackSurface}>
                  <Image
                    source={SECTION_FALLBACK}
                    style={styles.cardFallbackImage}
                    resizeMode="cover"
                  />
                  <View style={styles.cardFallbackTint} />
                </View>
              )}
              <View style={styles.plateBadge}>
                <View style={styles.plateDot} />
                <Text style={styles.plateBadgeText}>{plateNo}</Text>
              </View>
              {isHereStation ? (
                <View style={styles.cardHereBadge}>
                  <PingBeacon
                    color="#F97316"
                    size={7}
                    reduceMotion={reduceMotion}
                  />
                  <Text style={styles.cardHereBadgeText}>YOU ARE HERE</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.cardHairline} />

            <View style={styles.cardEditorialBody}>
              <View style={styles.cardTopMetaRow}>
                <Text style={styles.cardMetaMono}>
                  ARCHIVE {plateNo} · {card.infoPointCount}{' '}
                  {card.infoPointCount === 1 ? 'TOPIC' : 'TOPICS'}
                </Text>
              </View>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {card.section.title}
              </Text>
              <View style={styles.cardFooterRow}>
                <Text style={styles.cardExploreText}>EXPLORE EXHIBIT</Text>
                <View style={styles.playAffordance}>
                  <Text style={styles.playAffordanceIcon}>→</Text>
                </View>
              </View>
            </View>
          </SlowBumpCard>
        </AnimaxxingPressable>
      </StaggerReveal>
    );
  };

  return (
    <ImageBackground
      source={HOME_BG}
      style={styles.container}
      resizeMode="cover">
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
            <Text style={styles.brandSub}>TU 142M · INS NAVY</Text>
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
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}>
        <Animated.View style={[styles.sectionsStage, stageEnterStyle]}>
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

                {allGroups.length > 0 ? (
                  <StaggerReveal
                    key="all_stations_card"
                    index={sectionCards.length}
                    baseDelay={110}
                    stepMs={80}
                    duration={440}
                    distance={26}
                    scaleFrom={0.93}
                    reduceMotion={reduceMotion}
                    triggerKey={`${selectedHomeLocId}_${showAll ? 'all' : 'cur'}`}>
                    <AnimaxxingPressable
                      onPress={() => setShowAll(prev => !prev)}
                      reduceMotion={reduceMotion}
                      accessibilityRole="button"
                      accessibilityLabel={
                        showAll
                          ? 'Show only current station sections'
                          : 'Show all locations and their sections'
                      }
                      style={[
                        styles.sectionCard,
                        styles.allCardSurface,
                        {width: cardWidth, height: cardHeight},
                      ]}>
                      <View
                        style={[
                          styles.cardAccentStripe,
                          styles.allCardStripe,
                        ]}
                      />
                      <View style={styles.cardMediaBox}>
                        <Image
                          source={SECTION_FALLBACK}
                          style={styles.cardFallbackImage}
                          resizeMode="cover"
                        />
                        <View style={styles.allCardOverlayTint} />
                        <View style={styles.plateBadge}>
                          <View style={styles.plateDot} />
                          <Text style={styles.plateBadgeText}>
                            {showAll ? 'CUR' : 'ALL'}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.cardHairline} />
                      <View style={styles.cardEditorialBody}>
                        <View style={styles.cardTopMetaRow}>
                          <Text style={styles.cardMetaMono}>
                            FULL AIRCRAFT · {allGroups.length}{' '}
                            {allGroups.length === 1 ? 'STATION' : 'STATIONS'}
                          </Text>
                        </View>
                        <Text style={styles.cardTitle} numberOfLines={2}>
                          {showAll ? 'Current Station Only' : 'All Stations & Exhibits'}
                        </Text>
                        <View style={styles.cardFooterRow}>
                          <Text style={styles.cardExploreText}>
                            {showAll ? 'CURRENT ONLY' : 'ALL'}
                          </Text>
                          <View style={styles.playAffordance}>
                            <Text style={styles.playAffordanceIcon}>
                              {showAll ? '↑' : '→'}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </AnimaxxingPressable>
                  </StaggerReveal>
                ) : null}
              </View>

              {showAll ? (
                <View style={styles.allGroupsWrap}>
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
        </Animated.View>
      </ScrollView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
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
    gap: spacing.md,
  },
  sectionsStage: {
    width: '100%',
    maxWidth: 1200,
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
    gap: spacing.lg,
    width: '100%',
  },
  allCardSurface: {
    borderColor: 'rgba(180, 83, 9, 0.45)',
  },
  allCardStripe: {
    backgroundColor: '#B45309',
  },
  allCardOverlayTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(11, 31, 58, 0.36)',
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
  cardHereBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 247, 237, 0.94)',
    borderColor: '#F97316',
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  cardHereBadgeText: {
    color: '#9A3412',
    fontFamily: typography.fontMono,
    fontSize: 9,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.9,
  },
  cardAccentStripe: {
    height: 3,
    width: '100%',
    backgroundColor: '#0B3D91',
  },
  cardMediaBox: {
    flex: 1.25,
    position: 'relative',
    backgroundColor: '#0F1E36',
    overflow: 'hidden',
  },
  cardBgImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  cardFallbackSurface: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#132744',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardFallbackImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    opacity: 0.72,
  },
  cardFallbackTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 17, 34, 0.25)',
  },
  plateBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(11, 31, 58, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  plateDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#F59E0B',
  },
  plateBadgeText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
  },
  cardHairline: {
    height: 1,
    backgroundColor: 'rgba(11, 31, 58, 0.14)',
  },
  cardEditorialBody: {
    flex: 1,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 9,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
  },
  cardTopMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardMetaMono: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
  },
  cardTitle: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
    lineHeight: 20,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(11, 31, 58, 0.08)',
  },
  cardExploreText: {
    color: '#475569',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
  },
  playAffordance: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(11, 61, 145, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(11, 61, 145, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playAffordanceIcon: {
    color: '#0B3D91',
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
  },
  allGroupsWrap: {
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
});

export default HomeScreen;

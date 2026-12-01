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
  useReduceMotion,
  useRiseIn,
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

  const cardWidth = Math.max(
    210,
    Math.min(310, (windowWidth - spacing.xl * 2 - spacing.md * 3) / 3),
  );
  const cardHeight = Math.max(150, Math.min(220, windowHeight * 0.24));

  const renderSectionCard = (card: SectionCardData, locationId: string) => {
    const imagePath = card.imagePath;
    return (
      <AnimaxxingPressable
        key={card.section._id}
        onPress={() => handleSectionCardPress(card, locationId)}
        reduceMotion={reduceMotion}
        accessibilityRole="button"
        accessibilityLabel={`Open section ${card.section.title}`}
        style={[styles.sectionCard, {width: cardWidth, height: cardHeight}]}>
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

        <View style={styles.cardBottomScrim}>
          <View style={styles.cardTextCol}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {card.section.title}
            </Text>
            <Text style={styles.cardMeta}>
              {card.infoPointCount}{' '}
              {card.infoPointCount === 1 ? 'Topic' : 'Topics'}
            </Text>
          </View>
          <View style={styles.playAffordance}>
            <Text style={styles.playAffordanceIcon}>▶</Text>
          </View>
        </View>
      </AnimaxxingPressable>
    );
  };

  return (
    <ImageBackground
      source={HOME_BG}
      style={styles.container}
      resizeMode="cover">
      <View style={styles.whiteOverlay} pointerEvents="none" />

      <View style={styles.topRow}>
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
            <Text style={styles.brandSub}>TU 142M - INS NAVY</Text>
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
      </View>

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
              <View style={styles.sectionsHeaderRow}>
                <Text style={styles.sectionsHeading}>
                  {(activeStationObj?.title || 'Station').toUpperCase()} SECTIONS
                </Text>
                {allGroups.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => setShowAll(prev => !prev)}
                    activeOpacity={0.8}
                    style={[
                      styles.allBtn,
                      showAll && styles.allBtnActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showAll
                        ? 'Show only current station sections'
                        : 'Show all locations and their sections'
                    }>
                    <Text
                      style={[
                        styles.allBtnText,
                        showAll && styles.allBtnTextActive,
                      ]}>
                      {showAll ? 'CURRENT ONLY' : 'ALL'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.cardsRow}>
                {sectionCards.map(card =>
                  renderSectionCard(card, selectedHomeLocId as string),
                )}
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
                        {group.cards.map(card =>
                          renderSectionCard(card, group.location._id),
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
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
  },
  brandTitle: {
    color: '#0B1F3A',
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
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
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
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
    fontSize: typography.caption,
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
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.6,
  },
  scrollBody: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  sectionsStage: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  sectionsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  sectionsHeading: {
    color: '#0B1F3A',
    fontSize: 13,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
  allBtn: {
    backgroundColor: 'rgba(11, 61, 145, 0.08)',
    borderColor: 'rgba(11, 61, 145, 0.35)',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  allBtnActive: {
    backgroundColor: '#0B3D91',
    borderColor: '#0B3D91',
  },
  allBtnText: {
    color: '#0B3D91',
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.6,
  },
  allBtnTextActive: {
    color: '#FFFFFF',
  },
  cardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  sectionCard: {
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(11, 31, 58, 0.2)',
    backgroundColor: '#0F1E36',
    position: 'relative',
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
    opacity: 0.7,
  },
  cardFallbackTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 17, 34, 0.35)',
  },
  cardBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(7, 17, 34, 0.78)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTextCol: {
    flex: 1,
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: typography.fontWeightBold,
    lineHeight: 18,
  },
  cardMeta: {
    color: '#CBD5E1',
    fontSize: 11,
    marginTop: 2,
  },
  playAffordance: {
    width: 28,
    height: 28,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playAffordanceIcon: {
    color: '#FBBF24',
    fontSize: 11,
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
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
  },
  allGroupBlock: {
    gap: spacing.sm,
  },
  allGroupHeading: {
    color: '#0B1F3A',
    fontSize: 13,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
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

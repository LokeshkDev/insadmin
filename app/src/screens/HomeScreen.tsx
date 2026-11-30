import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  ImageBackground,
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
  getSections,
  seedInitialData,
} from '../services/db/realmQueries';
import {
  HOMEPAGE_WELCOME_SCRIPT,
} from '../services/tts/narrationConfig';
import {ttsService} from '../services/tts/ttsService';
import {Location, Section, useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {useTtsStore} from '../store/ttsStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Home'>;

const RAJALI_CREST = require('../assets/crest_312.png');
const HOME_BG = require('../assets/bg_home.jpg');
const AIRCRAFT_SIDEVIEW = require('../assets/aircraft_sideview.png');

interface NormalizedPin {
  id: string;
  shortLabel: string;
  title: string;
  xPct: number;
  yPct: number;
}

interface SectionCardData {
  section: Section;
  thumbnailPath: string | null;
  infoPointCount: number;
}

interface FlightState {
  sectionTitle: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

const BUILTIN_SIDEVIEW_PINS: Array<{
  id: 'tail' | 'fuselage' | 'wingPort' | 'wingStbd' | 'cockpit' | 'nose';
  shortLabel: string;
  defaultTitle: string;
  xPct: number;
  yPct: number;
}> = [
  {id: 'tail', shortLabel: 'TAIL', defaultTitle: 'Tail Assembly', xPct: 0.145, yPct: 0.34},
  {id: 'fuselage', shortLabel: 'FUS', defaultTitle: 'Centre Fuselage', xPct: 0.445, yPct: 0.56},
  {id: 'wingPort', shortLabel: 'PRT', defaultTitle: 'Port Wing', xPct: 0.565, yPct: 0.57},
  {id: 'wingStbd', shortLabel: 'STB', defaultTitle: 'Starboard Wing', xPct: 0.745, yPct: 0.56},
  {id: 'cockpit', shortLabel: 'CPT', defaultTitle: 'Flight Cockpit', xPct: 0.885, yPct: 0.52},
  {id: 'nose', shortLabel: 'NOS', defaultTitle: 'Nose & Radar', xPct: 0.945, yPct: 0.59},
];

const BUILTIN_IDS = new Set<string>(BUILTIN_SIDEVIEW_PINS.map(p => p.id));

function normalizeImageUri(localPath: string): string {
  if (
    localPath.startsWith('file://') ||
    localPath.startsWith('content://') ||
    localPath.startsWith('http://') ||
    localPath.startsWith('https://')
  ) {
    return localPath;
  }
  return `file://${localPath}`;
}

function customCoordsToSideviewPct(
  mapX?: number,
  mapY?: number,
): {xPct: number; yPct: number} {
  // Vertical model has nose near y=20..50 and tail near y=430..470 on 300x500 canvas
  const vy = typeof mapY === 'number' ? mapY : 250;
  const vx = typeof mapX === 'number' ? mapX : 150;
  const xPct = Math.max(0.08, Math.min(0.95, 1 - vy / 500));
  const offsetFromCenter = (vx - 150) / 150;
  const yPct = Math.max(0.25, Math.min(0.75, 0.55 + offsetFromCenter * 0.1));
  return {xPct, yPct};
}

const HomeScreen: React.FC<Props> = ({navigation}) => {
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const contentRevision = useContentStore(state => state.contentRevision);
  const setSelectedLocation = useContentStore(
    state => state.setSelectedLocation,
  );
  const welcomeStatus = useTtsStore(state => state.welcomeStatus);
  const audioUnavailableReason = useTtsStore(
    state => state.audioUnavailableReason,
  );

  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedHomeLocId, setSelectedHomeLocId] = useState<string | null>(
    null,
  );
  const [sectionCards, setSectionCards] = useState<SectionCardData[]>([]);
  const [pressedSectionId, setPressedSectionId] = useState<string | null>(null);
  const [aircraftBox, setAircraftBox] = useState({width: 0, height: 0});
  const [reduceMotion, setReduceMotion] = useState(false);
  const [flightState, setFlightState] = useState<FlightState | null>(null);

  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const isNavigatingRef = useRef(false);
  const aircraftStageRef = useRef<View | null>(null);
  const cardRefs = useRef<Record<string, View | null>>({});

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const flightProgress = useRef(new Animated.Value(0)).current;
  const activeFlightAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (mounted) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      enabled => setReduceMotion(enabled),
    );
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulseAnim.setValue(1);
      return;
    }
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    pulseLoop.start();
    return () => pulseLoop.stop();
  }, [pulseAnim, reduceMotion]);

  const loadSectionCardsForLocation = useCallback((locId: string | null) => {
    if (!locId) {
      setSectionCards([]);
      return;
    }
    try {
      const secs = getSections(locId);
      const cards: SectionCardData[] = secs.map(sec => {
        const pts = getInfoPoints(sec._id);
        let thumbnailPath: string | null = null;
        for (const pt of pts) {
          const imgs = getImages(pt._id);
          if (imgs.length > 0 && imgs[0].localPath) {
            thumbnailPath = imgs[0].localPath;
            break;
          }
        }
        return {
          section: sec,
          thumbnailPath,
          infoPointCount: pts.length,
        };
      });
      setSectionCards(cards);
    } catch {
      setSectionCards([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      isNavigatingRef.current = false;
      setFlightState(null);
      setPressedSectionId(null);
      flightProgress.setValue(0);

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

          // Play welcome voice-over once per fresh homepage entry
          ttsService.playWelcome().catch(() => undefined);
        } catch {
          // Keep UI functional even if DB or audio fails
        }
      };

      initHome();

      return () => {
        active = false;
        activeFlightAnimRef.current?.stop();
        activeFlightAnimRef.current = null;
        ttsService.stopWelcome();
      };
    }, [
      assignedLocation,
      contentRevision,
      flightProgress,
      loadSectionCardsForLocation,
    ]),
  );

  // Sync displayed section cards whenever user taps a pin on the aircraft side-view
  useEffect(() => {
    if (selectedHomeLocId) {
      loadSectionCardsForLocation(selectedHomeLocId);
    } else {
      setSectionCards([]);
    }
  }, [selectedHomeLocId, contentRevision, loadSectionCardsForLocation]);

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

  const handlePinSelect = (locationId: string) => {
    if (isNavigatingRef.current) {
      return;
    }
    setSelectedHomeLocId(locationId);
    setSelectedLocation(locationId);
  };

  const navigateToSection = useCallback(
    (locationId: string, sectionId: string) => {
      isNavigatingRef.current = false;
      setFlightState(null);
      setPressedSectionId(null);
      navigation.navigate('Main', {locationId, sectionId});
    },
    [navigation],
  );

  const handleSectionCardPress = (card: SectionCardData) => {
    if (isNavigatingRef.current || !selectedHomeLocId) {
      return;
    }
    isNavigatingRef.current = true;
    setPressedSectionId(card.section._id);
    setSelectedLocation(selectedHomeLocId);

    // Stop homepage welcome audio before section screen opens
    ttsService.stopWelcome();

    if (reduceMotion) {
      navigateToSection(selectedHomeLocId, card.section._id);
      return;
    }

    const startMeasurement = new Promise<{x: number; y: number}>(resolve => {
      if (aircraftStageRef.current?.measureInWindow) {
        aircraftStageRef.current.measureInWindow((x, y, w, h) => {
          resolve({x: x + w * 0.55, y: y + h * 0.5});
        });
      } else {
        resolve({x: windowWidth * 0.5, y: windowHeight * 0.42});
      }
    });

    const targetNode = cardRefs.current[card.section._id];
    const endMeasurement = new Promise<{x: number; y: number}>(resolve => {
      if (targetNode?.measureInWindow) {
        targetNode.measureInWindow((x, y, w, h) => {
          resolve({x: x + w * 0.5, y: y + h * 0.5});
        });
      } else {
        resolve({x: windowWidth * 0.5, y: windowHeight * 0.78});
      }
    });

    Promise.all([startMeasurement, endMeasurement])
      .then(([startPt, endPt]) => {
        flightProgress.setValue(0);
        setFlightState({
          sectionTitle: card.section.title,
          startX: startPt.x,
          startY: startPt.y,
          endX: endPt.x,
          endY: endPt.y,
        });

        const anim = Animated.timing(flightProgress, {
          toValue: 1,
          duration: 420,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        });
        activeFlightAnimRef.current = anim;
        anim.start(({finished}) => {
          activeFlightAnimRef.current = null;
          if (finished) {
            navigateToSection(selectedHomeLocId, card.section._id);
          } else {
            isNavigatingRef.current = false;
            setFlightState(null);
            setPressedSectionId(null);
          }
        });
      })
      .catch(() => {
        navigateToSection(selectedHomeLocId, card.section._id);
      });
  };

  const locById = useMemo(
    () => new Map(locations.map(l => [l._id, l])),
    [locations],
  );
  const hasDbList = locations.length > 0;
  const resolvedConfiguredLoc = assignedLocation
    ? locById.get(assignedLocation)
    : undefined;
  const activeStationObj = selectedHomeLocId
    ? locById.get(selectedHomeLocId)
    : undefined;

  const pins: NormalizedPin[] = useMemo(() => {
    const builtins = BUILTIN_SIDEVIEW_PINS.filter(
      p => !hasDbList || locById.has(p.id),
    ).map(p => ({
      id: p.id,
      shortLabel: p.shortLabel,
      title: locById.get(p.id)?.title || p.defaultTitle,
      xPct: p.xPct,
      yPct: p.yPct,
    }));

    const customs = locations
      .filter(
        l =>
          !BUILTIN_IDS.has(l._id) &&
          typeof l.mapX === 'number' &&
          typeof l.mapY === 'number',
      )
      .map(l => {
        const {xPct, yPct} = customCoordsToSideviewPct(l.mapX, l.mapY);
        return {
          id: l._id,
          shortLabel: l.title.slice(0, 4).toUpperCase(),
          title: l.title,
          xPct,
          yPct,
        };
      });

    return [...builtins, ...customs];
  }, [hasDbList, locById, locations]);

  // Keep aircraft side-view cleanly proportioned across 1280x800, 1920x1200, 2560x1600
  const maxAircraftHeight = Math.max(175, Math.min(270, windowHeight * 0.34));
  const maxAircraftWidth = Math.min(windowWidth - spacing.xl * 2, maxAircraftHeight * 3);

  const cardWidth = Math.max(
    210,
    Math.min(310, (windowWidth - spacing.xl * 2 - spacing.md * 3) / 3),
  );
  const cardHeight = Math.max(124, Math.min(168, windowHeight * 0.21));

  // Flight arc interpolation
  const flyTranslateX = flightState
    ? flightProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [flightState.startX - 96, flightState.endX - 96],
      })
    : 0;
  const flyTranslateY = flightState
    ? flightProgress.interpolate({
        inputRange: [0, 0.45, 1],
        outputRange: [
          flightState.startY - 32,
          Math.min(flightState.startY, flightState.endY) - 52,
          flightState.endY - 32,
        ],
      })
    : 0;
  const flyScale = flightProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.84, 0.6],
  });
  const flyOpacity = flightProgress.interpolate({
    inputRange: [0, 0.85, 1],
    outputRange: [0.98, 0.92, 0.25],
  });

  return (
    <ImageBackground
      source={HOME_BG}
      style={styles.container}
      resizeMode="cover">
      <View style={styles.bgScrim} pointerEvents="none" />

      {/* Top Museum Crest Bar + Welcome Strip */}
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
            <Text style={styles.brandSub}>INDIAN NAVY · INAS 312 · INS RAJALI</Text>
            <Text style={styles.brandTitle}>NAVAL AVIATION MUSEUM</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.welcomeBox}>
          <Text style={styles.welcomeHeading}>{HOMEPAGE_WELCOME_SCRIPT}</Text>
          <TouchableOpacity
            onPress={() => ttsService.playWelcome()}
            style={styles.welcomePlayBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Replay welcome voice-over">
            <Text style={styles.welcomePlayIcon}>
              {welcomeStatus === 'playing' ? '🔊' : '▶'}
            </Text>
            <Text style={styles.welcomePlayLabel}>
              {welcomeStatus === 'playing'
                ? 'Welcome Playing'
                : welcomeStatus === 'unavailable'
                  ? 'Welcome Audio Unavailable'
                  : 'Replay Welcome'}
            </Text>
          </TouchableOpacity>
          {welcomeStatus === 'unavailable' && audioUnavailableReason ? (
            <Text style={styles.audioNotice} numberOfLines={1}>
              {audioUnavailableReason}
            </Text>
          ) : null}
        </View>

        {resolvedConfiguredLoc ? (
          <View style={styles.stationPill}>
            <Animated.View
              style={[styles.stationDot, {opacity: pulseAnim}]}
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
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}>
        {/* Middle: Right-Facing Aircraft Side-View with Responsive Location Pins */}
        <View style={styles.aircraftPanel}>
          <View style={styles.aircraftHeaderRow}>
            <Text style={styles.aircraftPanelTitle}>
              TU-142M MARITIME RECONNAISSANCE AIRCRAFT
            </Text>
            <Text style={styles.aircraftPanelHint}>
              {activeStationObj
                ? `Showing sections for: ${activeStationObj.title}`
                : 'Select a configured station in Admin Setup to explore sections'}
            </Text>
          </View>

          <View
            ref={aircraftStageRef}
            style={[
              styles.sideviewFrame,
              {
                width: maxAircraftWidth,
                height: maxAircraftWidth / 3,
                maxHeight: maxAircraftHeight,
              },
            ]}
            onLayout={e => {
              const {width, height} = e.nativeEvent.layout;
              if (width > 0 && height > 0) {
                setAircraftBox({width, height});
              }
            }}>
            <Image
              source={AIRCRAFT_SIDEVIEW}
              style={styles.sideviewImage}
              resizeMode="contain"
              accessibilityLabel="Tu-142M side-view aircraft diagram"
            />

            {aircraftBox.width > 0 &&
              aircraftBox.height > 0 &&
              pins.map(pin => {
                const isConfiguredPin =
                  resolvedConfiguredLoc?._id === pin.id;
                const isViewingPin = selectedHomeLocId === pin.id;
                const pinX = pin.xPct * aircraftBox.width;
                const pinY = pin.yPct * aircraftBox.height;

                return (
                  <TouchableOpacity
                    key={pin.id}
                    onPress={() => handlePinSelect(pin.id)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${pin.title} station`}
                    style={[
                      styles.pinAnchor,
                      {
                        left: pinX - 24,
                        top: pinY - 24,
                      },
                    ]}>
                    {isConfiguredPin ? (
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.pinConfiguredRing,
                          {opacity: pulseAnim},
                        ]}
                      />
                    ) : null}
                    <View
                      style={[
                        styles.pinDot,
                        isConfiguredPin && styles.pinDotConfigured,
                        isViewingPin && !isConfiguredPin && styles.pinDotViewing,
                      ]}>
                      <Text style={styles.pinShortText}>{pin.shortLabel}</Text>
                    </View>
                    <View
                      style={[
                        styles.pinLabelBox,
                        (isConfiguredPin || isViewingPin) &&
                          styles.pinLabelBoxActive,
                      ]}>
                      <Text style={styles.pinLabelText} numberOfLines={1}>
                        {pin.title}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
          </View>
        </View>

        {/* Bottom: Related Section Image Cards for the Selected/Configured Station */}
        <View style={styles.sectionsStage}>
          {!resolvedConfiguredLoc && !selectedHomeLocId ? (
            <View style={styles.emptyStationCard}>
              <Text style={styles.emptyStationTitle}>
                Museum Station Setup Required
              </Text>
              <Text style={styles.emptyStationDesc}>
                No configured aircraft station matches this tablet. Open Admin Setup to assign a station and display its sections.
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
                <Text style={styles.sectionsSub}>
                  Tap any section card to inspect diagrams, photos &amp; audio narration
                </Text>
              </View>

              <View style={styles.cardsRow}>
                {sectionCards.map(card => {
                  const isPressed = pressedSectionId === card.section._id;
                  return (
                    <View
                      key={card.section._id}
                      ref={el => {
                        cardRefs.current[card.section._id] = el;
                      }}
                      collapsable={false}>
                      <TouchableOpacity
                        onPress={() => handleSectionCardPress(card)}
                        activeOpacity={0.88}
                        accessibilityRole="button"
                        accessibilityLabel={`Open section ${card.section.title}`}
                        style={[
                          styles.sectionCard,
                          {width: cardWidth, height: cardHeight},
                          isPressed && styles.sectionCardPressed,
                        ]}>
                        {card.thumbnailPath ? (
                          <Image
                            source={{uri: normalizeImageUri(card.thumbnailPath)}}
                            style={styles.cardBgImage}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.cardFallbackSurface}>
                            <Image
                              source={AIRCRAFT_SIDEVIEW}
                              style={styles.cardFallbackJet}
                              resizeMode="contain"
                            />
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
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {/* Flight Transition Overlay */}
      {flightState ? (
        <View style={styles.flightOverlay} pointerEvents="none">
          <Animated.View
            style={[
              styles.flightSpriteWrap,
              {
                opacity: flyOpacity,
                transform: [
                  {translateX: flyTranslateX},
                  {translateY: flyTranslateY},
                  {scale: flyScale},
                  {rotate: '8deg'},
                ],
              },
            ]}>
            <Image
              source={AIRCRAFT_SIDEVIEW}
              style={styles.flightAircraftImg}
              resizeMode="contain"
            />
            <View style={styles.flightBadge}>
              <Text style={styles.flightBadgeText} numberOfLines={1}>
                {flightState.sectionTitle}
              </Text>
            </View>
          </Animated.View>
        </View>
      ) : null}
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#071122',
  },
  bgScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 17, 34, 0.48)',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.md,
    backgroundColor: 'rgba(7, 17, 34, 0.62)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.14)',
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
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
  },
  welcomeBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  welcomeHeading: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.6,
  },
  welcomePlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  welcomePlayIcon: {
    color: '#FBBF24',
    fontSize: 11,
  },
  welcomePlayLabel: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: typography.fontWeightSemibold,
  },
  audioNotice: {
    color: '#CBD5E1',
    fontSize: 10,
    maxWidth: 340,
  },
  stationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(249, 115, 22, 0.22)',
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
    color: '#FFFFFF',
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  unconfiguredPill: {
    backgroundColor: 'rgba(220, 38, 38, 0.22)',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  unconfiguredText: {
    color: '#FEE2E2',
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
  },
  scrollBody: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  aircraftPanel: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderColor: 'rgba(255, 255, 255, 0.35)',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  aircraftHeaderRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  aircraftPanelTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
  },
  aircraftPanelHint: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: typography.fontWeightSemibold,
  },
  sideviewFrame: {
    position: 'relative',
    alignSelf: 'center',
    justifyContent: 'center',
  },
  sideviewImage: {
    width: '100%',
    height: '100%',
  },
  pinAnchor: {
    position: 'absolute',
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinConfiguredRing: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2.5,
    borderColor: '#F97316',
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
  },
  pinDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDotConfigured: {
    backgroundColor: '#EA580C',
    borderColor: '#FFFFFF',
    borderWidth: 2,
  },
  pinDotViewing: {
    backgroundColor: colors.accent,
    borderColor: '#FBBF24',
    borderWidth: 2,
  },
  pinShortText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: typography.fontWeightBold,
  },
  pinLabelBox: {
    position: 'absolute',
    top: 38,
    backgroundColor: 'rgba(11, 31, 58, 0.82)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    minWidth: 68,
    maxWidth: 112,
  },
  pinLabelBoxActive: {
    backgroundColor: '#0B1F3A',
    borderWidth: 1,
    borderColor: '#F97316',
  },
  pinLabelText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: typography.fontWeightSemibold,
    textAlign: 'center',
  },
  sectionsStage: {
    backgroundColor: 'rgba(7, 17, 34, 0.68)',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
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
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
  sectionsSub: {
    color: '#CBD5E1',
    fontSize: 12,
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
    borderColor: 'rgba(255, 255, 255, 0.25)',
    backgroundColor: '#0F1E36',
    position: 'relative',
  },
  sectionCardPressed: {
    opacity: 0.85,
    transform: [{scale: 0.985}],
    borderColor: '#FBBF24',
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
    padding: spacing.md,
  },
  cardFallbackJet: {
    width: '80%',
    height: '52%',
    opacity: 0.45,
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
  emptyStationCard: {
    paddingVertical: spacing.md,
    alignItems: 'center',
    gap: 8,
  },
  emptyStationTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: typography.fontWeightBold,
  },
  emptyStationDesc: {
    color: '#CBD5E1',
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
  flightOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 50,
  },
  flightSpriteWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 192,
    alignItems: 'center',
  },
  flightAircraftImg: {
    width: 192,
    height: 64,
  },
  flightBadge: {
    marginTop: 2,
    backgroundColor: 'rgba(11, 31, 58, 0.92)',
    borderWidth: 1,
    borderColor: '#FBBF24',
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 190,
  },
  flightBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
  },
});

export default HomeScreen;

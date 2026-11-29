import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Circle,
  G,
  Line,
  Path,
  Text as SvgText,
} from 'react-native-svg';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import NavalJetBackdrop from '../components/NavalJetBackdrop/NavalJetBackdrop';
import {openRealm} from '../services/db/realmConfig';
import {getLocations, seedInitialData} from '../services/db/realmQueries';
import {Location, useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {colors, getLocationColor} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Home'>;

const RAJALI_CREST = require('../assets/ins-rajali.png');
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedG = Animated.createAnimatedComponent(G);

interface BuiltinRegion {
  id: 'nose' | 'cockpit' | 'wingPort' | 'wingStbd' | 'fuselage' | 'tail';
  shortLabel: string;
  defaultTitle: string;
  cx: number;
  cy: number;
}

const BUILTIN_REGIONS: BuiltinRegion[] = [
  {id: 'nose', shortLabel: 'NOS', defaultTitle: 'Nose & Radar', cx: 150, cy: 50},
  {
    id: 'cockpit',
    shortLabel: 'CPT',
    defaultTitle: 'Flight Cockpit',
    cx: 150,
    cy: 120,
  },
  {
    id: 'wingPort',
    shortLabel: 'PRT',
    defaultTitle: 'Port Wing',
    cx: 55,
    cy: 190,
  },
  {
    id: 'wingStbd',
    shortLabel: 'STB',
    defaultTitle: 'Starboard Wing',
    cx: 245,
    cy: 190,
  },
  {
    id: 'fuselage',
    shortLabel: 'FUS',
    defaultTitle: 'Centre Fuselage',
    cx: 150,
    cy: 280,
  },
  {
    id: 'tail',
    shortLabel: 'TAIL',
    defaultTitle: 'Tail Assembly',
    cx: 150,
    cy: 430,
  },
];

const BUILTIN_IDS = new Set<string>(BUILTIN_REGIONS.map(r => r.id));

/** Converts vertical jet coords (0..300 x 0..500) into horizontal right-facing coords (20..520 x 0..300) */
function toHorizontalCoords(vx: number, vy: number): {hx: number; hy: number} {
  return {
    hx: 520 - vy,
    hy: vx,
  };
}

const HomeScreen: React.FC<Props> = ({navigation}) => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const contentRevision = useContentStore(state => state.contentRevision);
  const setSelectedLocation = useContentStore(
    state => state.setSelectedLocation,
  );

  const [locations, setLocations] = useState<Location[]>([]);
  const [animatingLocId, setAnimatingLocId] = useState<string | null>(null);
  const [svgBox, setSvgBox] = useState({width: 0, height: 0});
  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const isNavigatingRef = useRef(false);

  const stageScaleAnim = useRef(new Animated.Value(1)).current;
  const tapBurstRadius = useRef(new Animated.Value(16)).current;
  const tapBurstOpacity = useRef(new Animated.Value(0)).current;
  const blinkAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const blinkLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(blinkAnim, {
          toValue: 0.2,
          duration: 520,
          useNativeDriver: false,
        }),
        Animated.timing(blinkAnim, {
          toValue: 1,
          duration: 520,
          useNativeDriver: false,
        }),
      ]),
    );
    blinkLoop.start();
    return () => blinkLoop.stop();
  }, [blinkAnim]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      isNavigatingRef.current = false;
      setAnimatingLocId(null);
      stageScaleAnim.setValue(1);
      tapBurstOpacity.setValue(0);

      const loadStations = async () => {
        try {
          await openRealm();
          seedInitialData();
          const allLocs = getLocations();
          if (active) {
            setLocations(allLocs);
          }
        } catch {
          // Keep existing state
        }
      };
      loadStations();
      return () => {
        active = false;
      };
    }, [contentRevision, stageScaleAnim, tapBurstOpacity]),
  );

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

  const handleAdminSecret = () => {
    navigation.navigate('AdminLogin');
  };

  const handleSelectAndLaunch = (locationId: string) => {
    if (isNavigatingRef.current) {
      return;
    }
    isNavigatingRef.current = true;
    setAnimatingLocId(locationId);
    setSelectedLocation(locationId);

    tapBurstRadius.setValue(18);
    tapBurstOpacity.setValue(0.85);

    Animated.parallel([
      Animated.sequence([
        Animated.timing(stageScaleAnim, {
          toValue: 1.035,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(stageScaleAnim, {
          toValue: 1.0,
          duration: 120,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(tapBurstRadius, {
        toValue: 50,
        duration: 260,
        useNativeDriver: false,
      }),
      Animated.timing(tapBurstOpacity, {
        toValue: 0,
        duration: 260,
        useNativeDriver: false,
      }),
    ]).start(() => {
      isNavigatingRef.current = false;
      navigation.navigate('Main', {locationId});
    });
  };

  const locById = new Map(locations.map(l => [l._id, l]));
  const hasDbList = locations.length > 0;
  const activeId = animatingLocId || assignedLocation || 'cockpit';
  const assignedLocObj = locById.get(assignedLocation || 'cockpit');
  const assignedTitle =
    assignedLocObj?.title ||
    BUILTIN_REGIONS.find(r => r.id === assignedLocation)?.defaultTitle ||
    'Flight Cockpit';

  // Clean uniform jet silhouette on Homepage (no bright highlight color on jet image itself)
  const getRegionStyle = (regionId: BuiltinRegion['id']) => {
    const exists = !hasDbList || locById.has(regionId);
    if (!exists) {
      return {
        fill: 'rgba(148, 163, 184, 0.12)',
        stroke: 'rgba(148, 163, 184, 0.30)',
        strokeWidth: 1.2,
      };
    }
    return {
      fill: 'rgba(11, 61, 145, 0.14)',
      stroke: 'rgba(11, 61, 145, 0.45)',
      strokeWidth: 1.8,
    };
  };

  const noseStyle = getRegionStyle('nose');
  const cockpitStyle = getRegionStyle('cockpit');
  const wingPortStyle = getRegionStyle('wingPort');
  const wingStbdStyle = getRegionStyle('wingStbd');
  const fuselageStyle = getRegionStyle('fuselage');
  const tailStyle = getRegionStyle('tail');

  const activeRegions = BUILTIN_REGIONS.filter(
    r => !hasDbList || locById.has(r.id),
  ).map(r => {
    const dbLoc = locById.get(r.id);
    const vx = typeof dbLoc?.mapX === 'number' ? dbLoc.mapX : r.cx;
    const vy = typeof dbLoc?.mapY === 'number' ? dbLoc.mapY : r.cy;
    const {hx, hy} = toHorizontalCoords(vx, vy);
    return {
      id: r.id,
      shortLabel: r.shortLabel,
      title: dbLoc?.title || r.defaultTitle,
      hx,
      hy,
    };
  });

  const customMappedMarkers = locations
    .filter(
      l =>
        !BUILTIN_IDS.has(l._id) &&
        typeof l.mapX === 'number' &&
        typeof l.mapY === 'number',
    )
    .map(l => {
      const {hx, hy} = toHorizontalCoords(l.mapX ?? 150, l.mapY ?? 250);
      return {
        id: l._id,
        shortLabel: l.title.slice(0, 4).toUpperCase(),
        title: l.title,
        hx,
        hy,
      };
    });

  const allMarkers = [...activeRegions, ...customMappedMarkers];
  const highlightedMarker =
    allMarkers.find(m => m.id === activeId) || allMarkers[0];

  return (
    <View style={styles.container}>
      <NavalJetBackdrop opacity={0.08} />

      {/* Clean Top Bar (no Language button) */}
      <View style={styles.topRow}>
        <TouchableOpacity
          onPress={handleLogoTap}
          onLongPress={handleAdminSecret}
          delayLongPress={1000}
          activeOpacity={0.85}
          style={styles.brandGroup}
          accessibilityRole="button"
          accessibilityLabel="INS Rajali Logo. Long press or tap 5 times for admin">
          <Image
            source={RAJALI_CREST}
            style={styles.crestImage}
            resizeMode="contain"
          />
          <View>
            <Text style={styles.brandSub}>INDIAN NAVY · NAVAL AIR MUSEUM</Text>
            <Text style={styles.brandTitle}>INS RAJALI AIRCRAFT EXPLORER</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.stationPill}
          onPress={() => handleSelectAndLaunch(assignedLocation || 'cockpit')}
          activeOpacity={0.8}>
          <Animated.View
            style={[styles.stationDot, {opacity: blinkAnim}]}
          />
          <Text style={styles.stationText}>
            CURRENT LOCATION: {assignedTitle.toUpperCase()}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Full Horizontal Jet View */}
      <Animated.View
        style={[
          styles.jetCard,
          {transform: [{scale: stageScaleAnim}]},
        ]}>
        <Text style={styles.promptText}>
          Select any aircraft station on the jet to view sections, photos &amp; audio narration
        </Text>

        <View
          style={styles.jetSvgWrap}
          onLayout={e => {
            const {width, height} = e.nativeEvent.layout;
            if (width > 0 && height > 0) {
              setSvgBox({width, height});
            }
          }}>
          <View
            style={[
              styles.jetAspectBox,
              svgBox.width > 0 && svgBox.height > 0
                ? {
                    width: Math.min(svgBox.width, (svgBox.height * 540) / 300),
                    height: Math.min(svgBox.height, (svgBox.width * 300) / 540),
                  }
                : {width: '100%', height: '100%'},
            ]}>
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 540 300"
              preserveAspectRatio="xMidYMid meet">
              {/* Horizontal tactical centerline & wing span reference grid */}
              <Line
                x1="14"
                y1="150"
                x2="526"
                y2="150"
                stroke="rgba(11, 61, 145, 0.16)"
                strokeWidth="1.2"
                strokeDasharray="6,6"
              />
              <Line
                x1="300"
                y1="10"
                x2="300"
                y2="290"
                stroke="rgba(11, 61, 145, 0.12)"
                strokeWidth="1.2"
                strokeDasharray="6,6"
              />

              {/* Vertical 300x500 aircraft rotated 90deg clockwise -> Horizontal facing right */}
              <G transform="translate(520, 0) rotate(90)">
                {/* Nose & Radar */}
                <Path
                  d="M 150 22 C 162 24, 171 48, 173 82 L 127 82 C 129 48, 138 24, 150 22 Z"
                  fill={noseStyle.fill}
                  stroke={noseStyle.stroke}
                  strokeWidth={noseStyle.strokeWidth}
                  onPress={() =>
                    (!hasDbList || locById.has('nose')) &&
                    handleSelectAndLaunch('nose')
                  }
                />

                {/* Cockpit */}
                <Path
                  d="M 127 82 L 173 82 C 176 105, 176 128, 175 148 L 125 148 C 124 128, 124 105, 127 82 Z"
                  fill={cockpitStyle.fill}
                  stroke={cockpitStyle.stroke}
                  strokeWidth={cockpitStyle.strokeWidth}
                  onPress={() =>
                    (!hasDbList || locById.has('cockpit')) &&
                    handleSelectAndLaunch('cockpit')
                  }
                />
                <Path
                  d="M 134 98 C 142 90, 158 90, 166 98 L 163 114 C 154 110, 146 110, 137 114 Z"
                  fill="rgba(11, 61, 145, 0.22)"
                  stroke={cockpitStyle.stroke}
                  strokeWidth={1.1}
                  onPress={() =>
                    (!hasDbList || locById.has('cockpit')) &&
                    handleSelectAndLaunch('cockpit')
                  }
                />

                {/* Port Wing & Engines 1-2 */}
                <G
                  onPress={() =>
                    (!hasDbList || locById.has('wingPort')) &&
                    handleSelectAndLaunch('wingPort')
                  }>
                  <Path
                    d="M 125 150 L 14 234 L 14 256 L 44 252 L 125 242 Z"
                    fill={wingPortStyle.fill}
                    stroke={wingPortStyle.stroke}
                    strokeWidth={wingPortStyle.strokeWidth}
                  />
                  <Path
                    d="M 48 180 C 48 172, 62 172, 62 180 L 63 226 C 63 232, 47 232, 47 226 Z"
                    fill={wingPortStyle.fill}
                    stroke={wingPortStyle.stroke}
                    strokeWidth={wingPortStyle.strokeWidth}
                  />
                  <Path
                    d="M 86 164 C 86 156, 102 156, 102 164 L 103 212 C 103 218, 85 218, 85 212 Z"
                    fill={wingPortStyle.fill}
                    stroke={wingPortStyle.stroke}
                    strokeWidth={wingPortStyle.strokeWidth}
                  />
                </G>

                {/* Starboard Wing & Engines 3-4 */}
                <G
                  onPress={() =>
                    (!hasDbList || locById.has('wingStbd')) &&
                    handleSelectAndLaunch('wingStbd')
                  }>
                  <Path
                    d="M 175 150 L 286 234 L 286 256 L 256 252 L 175 242 Z"
                    fill={wingStbdStyle.fill}
                    stroke={wingStbdStyle.stroke}
                    strokeWidth={wingStbdStyle.strokeWidth}
                  />
                  <Path
                    d="M 198 164 C 198 156, 214 156, 214 164 L 215 212 C 215 218, 197 218, 197 212 Z"
                    fill={wingStbdStyle.fill}
                    stroke={wingStbdStyle.stroke}
                    strokeWidth={wingStbdStyle.strokeWidth}
                  />
                  <Path
                    d="M 238 180 C 238 172, 252 172, 252 180 L 253 226 C 253 232, 237 232, 237 226 Z"
                    fill={wingStbdStyle.fill}
                    stroke={wingStbdStyle.stroke}
                    strokeWidth={wingStbdStyle.strokeWidth}
                  />
                </G>

                {/* Centre Fuselage */}
                <Path
                  d="M 125 148 L 175 148 L 175 338 C 175 358, 170 374, 165 386 L 135 386 C 130 374, 125 358, 125 338 Z"
                  fill={fuselageStyle.fill}
                  stroke={fuselageStyle.stroke}
                  strokeWidth={fuselageStyle.strokeWidth}
                  onPress={() =>
                    (!hasDbList || locById.has('fuselage')) &&
                    handleSelectAndLaunch('fuselage')
                  }
                />

                {/* Tail & Empennage */}
                <G
                  onPress={() =>
                    (!hasDbList || locById.has('tail')) &&
                    handleSelectAndLaunch('tail')
                  }>
                  <Path
                    d="M 135 386 L 165 386 L 156 468 C 154 476, 146 476, 144 468 Z"
                    fill={tailStyle.fill}
                    stroke={tailStyle.stroke}
                    strokeWidth={tailStyle.strokeWidth}
                  />
                  <Path
                    d="M 139 412 L 80 456 L 80 468 L 143 450 Z"
                    fill={tailStyle.fill}
                    stroke={tailStyle.stroke}
                    strokeWidth={tailStyle.strokeWidth}
                  />
                  <Path
                    d="M 161 412 L 220 456 L 220 468 L 157 450 Z"
                    fill={tailStyle.fill}
                    stroke={tailStyle.stroke}
                    strokeWidth={tailStyle.strokeWidth}
                  />
                </G>
              </G>

              {/* Tap Click Burst Ring Animation */}
              {animatingLocId && highlightedMarker ? (
                <AnimatedCircle
                  cx={highlightedMarker.hx}
                  cy={highlightedMarker.hy}
                  r={tapBurstRadius}
                  fill="none"
                  stroke={colors.accent}
                  strokeWidth={3.5}
                  opacity={tapBurstOpacity}
                />
              ) : null}

              {/* Clean Upright Station Markers with blinking Current Location */}
              {allMarkers.map(m => {
                const isCurrentAssigned =
                  m.id === (assignedLocation || 'cockpit');
                return (
                  <AnimatedG
                    key={m.id}
                    opacity={isCurrentAssigned ? blinkAnim : 1}
                    onPress={() => handleSelectAndLaunch(m.id)}>
                    {isCurrentAssigned ? (
                      <AnimatedCircle
                        cx={m.hx}
                        cy={m.hy}
                        r={24}
                        fill="none"
                        stroke={colors.accent}
                        strokeWidth={3}
                        opacity={blinkAnim}
                      />
                    ) : null}
                    <Circle
                      cx={m.hx}
                      cy={m.hy}
                      r={isCurrentAssigned ? 16 : 14}
                      fill={colors.accent}
                      stroke="#FFFFFF"
                      strokeWidth={isCurrentAssigned ? 2.5 : 2}
                    />
                    <SvgText
                      x={m.hx}
                      y={m.hy + 3.5}
                      fill="#FFFFFF"
                      fontSize="8.5"
                      fontWeight="700"
                      textAnchor="middle">
                      {m.shortLabel}
                    </SvgText>
                  </AnimatedG>
                );
              })}
            </Svg>

            {/* Reliable React Native touchable overlays aligned over each marker */}
            {svgBox.width > 0 &&
              svgBox.height > 0 &&
              allMarkers.map(m => {
                const renderedW = Math.min(
                  svgBox.width,
                  (svgBox.height * 540) / 300,
                );
                const renderedH = Math.min(
                  svgBox.height,
                  (svgBox.width * 300) / 540,
                );
                const left = (m.hx / 540) * renderedW - 22;
                const top = (m.hy / 300) * renderedH - 22;
                const isCurrentAssigned =
                  m.id === (assignedLocation || 'cockpit');
                return (
                  <TouchableOpacity
                    key={`hit_${m.id}`}
                    onPress={() => handleSelectAndLaunch(m.id)}
                    activeOpacity={0.65}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${m.title} sections`}
                    style={[styles.markerHitBox, {left, top}]}>
                    {isCurrentAssigned ? (
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.currentMarkerBlinkRing,
                          {opacity: blinkAnim},
                        ]}
                      />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
          </View>
        </View>

        {/* Clean Station Quick-Tap Strip */}
        <View style={styles.stationStrip}>
          {(hasDbList ? locations : BUILTIN_REGIONS.map(r => ({_id: r.id, title: r.defaultTitle}))).map(
            loc => {
              const isCurrent = loc._id === activeId;
              const locColor = getLocationColor(loc._id);
              return (
                <TouchableOpacity
                  key={loc._id}
                  style={[
                    styles.stationChip,
                    isCurrent && styles.stationChipActive,
                  ]}
                  onPress={() => handleSelectAndLaunch(loc._id)}
                  activeOpacity={0.8}>
                  <View
                    style={[
                      styles.chipDot,
                      {
                        backgroundColor: isCurrent
                          ? '#FFFFFF'
                          : locColor,
                      },
                    ]}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      isCurrent && styles.chipTextActive,
                    ]}>
                    {loc.title}
                  </Text>
                </TouchableOpacity>
              );
            },
          )}
        </View>
      </Animated.View>

      <View style={styles.bottomHint}>
        <Text style={styles.bottomHintText}>
          INS RAJALI NAVAL MUSEUM · TOUCH ANY STATION ON THE AIRCRAFT
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  crestImage: {
    width: 46,
    height: 46,
  },
  brandSub: {
    color: colors.highlight,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.6,
  },
  brandTitle: {
    color: colors.accent,
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
  stationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(217, 119, 6, 0.14)',
    borderColor: colors.highlight,
    borderWidth: 1.5,
    borderRadius: 20,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  stationDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.highlight,
  },
  stationText: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  jetCard: {
    flex: 1,
    marginVertical: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    justifyContent: 'space-between',
    elevation: 4,
    shadowColor: '#0B3D91',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    zIndex: 2,
  },
  promptText: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
    textAlign: 'center',
  },
  jetSvgWrap: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  jetAspectBox: {
    position: 'relative',
  },
  markerHitBox: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentMarkerBlinkRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2.5,
    borderColor: colors.accent,
  },
  stationStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  stationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1.2,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  stationChipActive: {
    backgroundColor: colors.highlight,
    borderColor: colors.highlight,
  },
  chipDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  chipText: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: typography.fontWeightBold,
  },
  bottomHint: {
    alignItems: 'center',
    zIndex: 2,
  },
  bottomHintText: {
    color: colors.textMuted,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
    letterSpacing: 1.3,
  },
});

export default HomeScreen;

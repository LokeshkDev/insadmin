import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {Circle, G, Text as SvgText} from 'react-native-svg';
import LocationMarker from '../LocationMarker/LocationMarker';
import {Location} from '../../store/contentStore';
import {useSettingsStore} from '../../store/settingsStore';
import {colors, getLocationColor} from '../../theme/colors';
import {USE_NATIVE_DRIVER} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

const AIRCRAFT_DIAGRAM = require('../../assets/aircraft.png');

export interface AircraftOutlineProps {
  selectedLocation: string;
  assignedLocation: string;
  customLocations?: Location[];
  onLocationPress: (locationId: string) => void;
  onLocationDoublePress?: (locationId: string) => void;
  isSpeaking?: boolean;
}

type RegionId =
  | 'nose'
  | 'cockpit'
  | 'wingPort'
  | 'wingStbd'
  | 'fuselage'
  | 'tail';

interface RegionDefinition {
  id: RegionId;
  shortLabel: string;
  title: string;
  cx: number;
  cy: number;
}

// Coordinates aligned directly to aircraft.png (1086x1448 -> 300x400 logical box)
const REGIONS: RegionDefinition[] = [
  {id: 'nose', shortLabel: 'NOS', title: 'Nose & Radar', cx: 150, cy: 38},
  {id: 'cockpit', shortLabel: 'CPT', title: 'Flight Cockpit', cx: 150, cy: 58},
  {id: 'wingPort', shortLabel: 'PRT', title: 'Port Wing', cx: 86, cy: 156},
  {id: 'wingStbd', shortLabel: 'STB', title: 'Starboard Wing', cx: 214, cy: 156},
  {id: 'fuselage', shortLabel: 'FUS', title: 'Centre Fuselage', cx: 150, cy: 212},
  {id: 'tail', shortLabel: 'TAIL', title: 'Tail Assembly', cx: 150, cy: 344},
];

// Measured Tu-142M propeller spinner hubs inside 300x400 coordinate space
const PROPELLER_HUBS: Array<{id: string; cx: number; cy: number; reverse?: boolean}> = [
  {id: 'eng1', cx: 74.7, cy: 126.3},
  {id: 'eng2', cx: 116.4, cy: 115.2, reverse: true},
  {id: 'eng3', cx: 184.1, cy: 115.4},
  {id: 'eng4', cx: 225.2, cy: 126.2, reverse: true},
];

const BUILTIN_IDS = new Set<string>([
  'nose',
  'cockpit',
  'wingPort',
  'wingStbd',
  'fuselage',
  'tail',
]);

const AircraftOutline: React.FC<AircraftOutlineProps> = ({
  selectedLocation,
  assignedLocation,
  customLocations = [],
  onLocationPress,
  onLocationDoublePress,
  isSpeaking = false,
}) => {
  const voiceoverEffectsEnabled = useSettingsStore(
    state => state.voiceoverEffectsEnabled,
  );
  const showVoiceoverFx = Boolean(isSpeaking && voiceoverEffectsEnabled);
  const [svgSize, setSvgSize] = useState({width: 0, height: 0});
  const [reduceMotion, setReduceMotion] = useState(false);
  const lastTapRef = useRef<{id: string; time: number}>({id: '', time: 0});

  const glowAnim = useRef(new Animated.Value(0.3)).current;
  const sonarScale = useRef(new Animated.Value(1)).current;
  const sonarOpacity = useRef(new Animated.Value(0)).current;
  const propSpinAnim = useRef(new Animated.Value(0)).current;
  const eqBar1 = useRef(new Animated.Value(0.3)).current;
  const eqBar2 = useRef(new Animated.Value(0.7)).current;
  const eqBar3 = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => setReduceMotion(v))
      .catch(() => undefined);
  }, []);

  const handleRegionTap = (locationId: string) => {
    const now = Date.now();
    const isDoubleTap =
      lastTapRef.current.id === locationId &&
      now - lastTapRef.current.time < 420;
    lastTapRef.current = {id: locationId, time: now};

    onLocationPress(locationId);
    if (isDoubleTap && onLocationDoublePress) {
      lastTapRef.current = {id: '', time: 0};
      onLocationDoublePress(locationId);
    }
  };

  useEffect(() => {
    if (reduceMotion) {
      glowAnim.setValue(0.45);
      return;
    }
    glowAnim.setValue(0.2);
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 0.72,
          duration: 650,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(glowAnim, {
          toValue: 0.2,
          duration: 650,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    glowLoop.start();
    return () => glowLoop.stop();
  }, [selectedLocation, glowAnim, reduceMotion]);

  useEffect(() => {
    if (!isSpeaking || reduceMotion) {
      propSpinAnim.setValue(0);
      return;
    }
    propSpinAnim.setValue(0);
    const spinLoop = Animated.loop(
      Animated.timing(propSpinAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    spinLoop.start();
    return () => spinLoop.stop();
  }, [isSpeaking, reduceMotion, propSpinAnim]);

  useEffect(() => {
    if (!showVoiceoverFx || reduceMotion) {
      sonarScale.setValue(1);
      sonarOpacity.setValue(0);
      return;
    }

    sonarScale.setValue(1);
    sonarOpacity.setValue(0.85);
    const sonarLoop = Animated.loop(
      Animated.parallel([
        Animated.timing(sonarScale, {
          toValue: 2.6,
          duration: 1300,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(sonarOpacity, {
          toValue: 0,
          duration: 1300,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );

    const makeEqLoop = (val: Animated.Value, duration: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: 1,
            duration,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(val, {
            toValue: 0.25,
            duration,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      );

    const eqLoops = [
      makeEqLoop(eqBar1, 210),
      makeEqLoop(eqBar2, 310),
      makeEqLoop(eqBar3, 250),
    ];

    sonarLoop.start();
    eqLoops.forEach(l => l.start());

    return () => {
      sonarLoop.stop();
      eqLoops.forEach(l => l.stop());
    };
  }, [showVoiceoverFx, reduceMotion, sonarScale, sonarOpacity, eqBar1, eqBar2, eqBar3]);

  const handleSvgLayout = (event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSvgSize({width, height});
    }
  };

  const locById = new Map(customLocations.map(l => [l._id, l]));
  const hasDbList = customLocations.length > 0;
  const effectiveRegions = REGIONS.filter(
    r => !hasDbList || locById.has(r.id),
  ).map(r => {
    const dbLoc = locById.get(r.id);
    return {
      ...r,
      title: dbLoc?.title || r.title,
      cx: typeof dbLoc?.mapX === 'number' ? dbLoc.mapX : r.cx,
      cy:
        typeof dbLoc?.mapY === 'number'
          ? (dbLoc.mapY / 500) * 400
          : r.cy,
    };
  });

  const mappedCustomLocations = customLocations.filter(
    loc =>
      !BUILTIN_IDS.has(loc._id) &&
      typeof loc.mapX === 'number' &&
      typeof loc.mapY === 'number',
  );

  const assignedCustom = mappedCustomLocations.find(
    loc => loc._id === assignedLocation,
  );
  const selectedCustom = mappedCustomLocations.find(
    loc => loc._id === selectedLocation,
  );
  const assignedRegion = effectiveRegions.find(r => r.id === assignedLocation);
  const assignedTitle =
    assignedRegion?.title ||
    assignedCustom?.title ||
    locById.get(assignedLocation)?.title ||
    assignedLocation;

  const selectedRegion =
    effectiveRegions.find(r => r.id === selectedLocation) ||
    (selectedCustom
      ? {
          id: 'cockpit' as RegionId,
          shortLabel: selectedCustom.title.slice(0, 3).toUpperCase(),
          title: selectedCustom.title,
          cx: selectedCustom.mapX ?? 150,
          cy: ((selectedCustom.mapY ?? 250) / 500) * 400,
        }
      : effectiveRegions[0] || REGIONS[0]);

  const propSpinCw = propSpinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const propSpinCcw = propSpinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  return (
    <View style={styles.container}>
      <View style={styles.topLegend}>
        <View style={styles.legendBadge}>
          <View
            style={[
              styles.legendDot,
              {backgroundColor: getLocationColor(assignedLocation)},
            ]}
          />
          <Text style={styles.legendText} numberOfLines={1}>
            STATION: {assignedTitle.toUpperCase()}
          </Text>
        </View>
        {isSpeaking ? (
          <View style={styles.voiceoverHudBadge}>
            <View style={styles.eqRow}>
              {[eqBar1, eqBar2, eqBar3].map((bar, idx) => (
                <Animated.View
                  key={idx}
                  style={[
                    styles.eqBar,
                    {
                      height: 13,
                      transform: [{scaleY: bar}],
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.voiceoverHudText}>NARRATING</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.diagramStage}>
        <View style={styles.diagramBox} onLayout={handleSvgLayout}>
          <Image
            source={AIRCRAFT_DIAGRAM}
            style={styles.aircraftImage}
            resizeMode="contain"
            accessibilityLabel="Tu-142M top-view aircraft diagram"
          />

          {/* 4 Animated Rotating Propellers while audio narration is reading */}
          {isSpeaking && svgSize.width > 0 && svgSize.height > 0
            ? PROPELLER_HUBS.map(hub => {
                const px = (hub.cx / 300) * svgSize.width;
                const py = (hub.cy / 400) * svgSize.height;
                const propSize = Math.max(28, Math.round(svgSize.width * 0.125));
                return (
                  <Animated.View
                    key={hub.id}
                    pointerEvents="none"
                    style={[
                      styles.propellerRotor,
                      {
                        width: propSize,
                        height: propSize,
                        borderRadius: propSize / 2,
                        left: px - propSize / 2,
                        top: py - propSize / 2,
                        transform: [
                          {rotate: hub.reverse ? propSpinCcw : propSpinCw},
                        ],
                      },
                    ]}>
                    <View style={styles.propBladeHorizontal} />
                    <View style={styles.propBladeVertical} />
                    <View style={styles.propHubCenter} />
                  </Animated.View>
                );
              })
            : null}

          {svgSize.width > 0 && svgSize.height > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: 48,
                height: 48,
                borderRadius: 24,
                borderWidth: 2.5,
                borderColor: colors.highlight,
                backgroundColor: 'rgba(217, 119, 6, 0.2)',
                left: (selectedRegion.cx / 300) * svgSize.width - 24,
                top: (selectedRegion.cy / 400) * svgSize.height - 24,
                opacity: glowAnim,
              }}
            />
          ) : null}

          {showVoiceoverFx && !reduceMotion && svgSize.width > 0 && svgSize.height > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: 34,
                height: 34,
                borderRadius: 17,
                borderWidth: 2.5,
                borderColor: colors.highlight,
                left: (selectedRegion.cx / 300) * svgSize.width - 17,
                top: (selectedRegion.cy / 400) * svgSize.height - 17,
                opacity: sonarOpacity,
                transform: [{scale: sonarScale}],
              }}
            />
          ) : null}

          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 300 400"
            preserveAspectRatio="xMidYMid meet"
            style={StyleSheet.absoluteFill}>

            {effectiveRegions.map(region => {
              const isSelected = selectedLocation === region.id;
              const isAssigned = assignedLocation === region.id;
              const regionColor = getLocationColor(region.id);
              const fill = isSelected
                ? colors.highlight
                : isAssigned
                  ? regionColor
                  : '#334155';
              return (
                <G
                  key={region.id}
                  onPress={() => handleRegionTap(region.id)}>
                  <Circle
                    cx={region.cx}
                    cy={region.cy}
                    r={isSelected ? 15 : 11}
                    fill={fill}
                    stroke="#FFFFFF"
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  <SvgText
                    x={region.cx}
                    y={region.cy + 3}
                    fill="#FFFFFF"
                    fontSize={isSelected ? '9' : '7.5'}
                    fontWeight="700"
                    textAnchor="middle">
                    {region.shortLabel}
                  </SvgText>
                </G>
              );
            })}

            {mappedCustomLocations.map(loc => {
              const cx = loc.mapX ?? 150;
              const cy = ((loc.mapY ?? 250) / 500) * 400;
              const isSelected = selectedLocation === loc._id;
              const isAssigned = assignedLocation === loc._id;
              const locColor = getLocationColor(loc._id);
              const shortLabel = loc.title.slice(0, 4).toUpperCase();
              return (
                <G key={loc._id} onPress={() => handleRegionTap(loc._id)}>
                  <Circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 15 : 11}
                    fill={
                      isSelected
                        ? colors.highlight
                        : isAssigned
                          ? locColor
                          : '#0B3D91'
                    }
                    stroke="#FFFFFF"
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  <SvgText
                    x={cx}
                    y={cy + 3}
                    fill="#FFFFFF"
                    fontSize={isSelected ? '8.5' : '7'}
                    fontWeight="700"
                    textAnchor="middle">
                    {shortLabel}
                  </SvgText>
                </G>
              );
            })}
          </Svg>

          {svgSize.width > 0 &&
            svgSize.height > 0 &&
            effectiveRegions.map(region => (
              <LocationMarker
                key={`marker_${region.id}`}
                id={region.id}
                label={region.shortLabel}
                x={(region.cx / 300) * svgSize.width}
                y={(region.cy / 400) * svgSize.height}
                isActive={selectedLocation === region.id}
                isAssigned={assignedLocation === region.id}
                regionColor={getLocationColor(region.id)}
                onPress={handleRegionTap}
              />
            ))}

          {svgSize.width > 0 &&
            svgSize.height > 0 &&
            mappedCustomLocations.map(loc => (
              <LocationMarker
                key={`marker_${loc._id}`}
                id={loc._id}
                label={loc.title.slice(0, 4).toUpperCase()}
                x={((loc.mapX ?? 150) / 300) * svgSize.width}
                y={((loc.mapY ?? 250) / 500) * svgSize.height}
                isActive={selectedLocation === loc._id}
                isAssigned={assignedLocation === loc._id}
                regionColor={getLocationColor(loc._id)}
                onPress={handleRegionTap}
              />
            ))}
        </View>
      </View>

      <View style={styles.footerBar}>
        <View style={styles.footerLegendRow}>
          <View style={styles.footerItem}>
            <View style={[styles.smallDot, {backgroundColor: colors.highlight}]} />
            <Text style={styles.footerLabel}>Selected</Text>
          </View>
          <View style={styles.footerItem}>
            <View
              style={[
                styles.smallDot,
                {backgroundColor: getLocationColor(assignedLocation)},
              ]}
            />
            <Text style={styles.footerLabel}>Assigned</Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => onLocationPress(assignedLocation)}
          style={styles.resetStationButton}
          activeOpacity={0.75}>
          <Text style={styles.resetStationText}>My Station</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    borderRightWidth: 1,
    borderRightColor: 'rgba(11, 31, 58, 0.14)',
    padding: spacing.sm,
    justifyContent: 'space-between',
  },
  topLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingVertical: spacing.xs,
  },
  voiceoverHudBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderColor: colors.highlight,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    gap: 6,
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 13,
    gap: 2,
  },
  eqBar: {
    width: 3,
    borderRadius: 1,
    backgroundColor: colors.highlight,
  },
  voiceoverHudText: {
    color: '#B45309',
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.7,
  },
  legendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderColor: 'rgba(11, 31, 58, 0.16)',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    gap: 8,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    color: colors.text,
    fontSize: typography.label,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.7,
  },
  diagramStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
  },
  diagramBox: {
    height: '100%',
    maxWidth: '100%',
    aspectRatio: 1086 / 1448,
    position: 'relative',
  },
  aircraftImage: {
    width: '100%',
    height: '100%',
  },
  propellerRotor: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: 'rgba(217, 119, 6, 0.65)',
    backgroundColor: 'rgba(11, 31, 58, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  propBladeHorizontal: {
    position: 'absolute',
    width: '86%',
    height: 2.5,
    borderRadius: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  propBladeVertical: {
    position: 'absolute',
    width: 2.5,
    height: '86%',
    borderRadius: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  propHubCenter: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D97706',
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderRadius: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(11, 31, 58, 0.14)',
  },
  footerLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  footerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  footerLabel: {
    color: colors.text,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
  },
  resetStationButton: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  resetStationText: {
    color: '#FFFFFF',
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
  },
});

export default AircraftOutline;

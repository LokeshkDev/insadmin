import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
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

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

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
  const sonarRadius = useRef(new Animated.Value(16)).current;
  const sonarOpacity = useRef(new Animated.Value(0)).current;
  const eqBar1 = useRef(new Animated.Value(0.3)).current;
  const eqBar2 = useRef(new Animated.Value(0.7)).current;
  const eqBar3 = useRef(new Animated.Value(0.5)).current;
  const eqBar4 = useRef(new Animated.Value(0.9)).current;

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
    glowAnim.setValue(0.15);
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 0.65,
          duration: 650,
          useNativeDriver: false,
        }),
        Animated.timing(glowAnim, {
          toValue: 0.15,
          duration: 650,
          useNativeDriver: false,
        }),
      ]),
    );
    glowLoop.start();
    return () => glowLoop.stop();
  }, [selectedLocation, glowAnim, reduceMotion]);

  useEffect(() => {
    if (!showVoiceoverFx || reduceMotion) {
      sonarRadius.setValue(16);
      sonarOpacity.setValue(0);
      return;
    }

    sonarRadius.setValue(16);
    sonarOpacity.setValue(0.85);
    const sonarLoop = Animated.loop(
      Animated.parallel([
        Animated.timing(sonarRadius, {
          toValue: 48,
          duration: 1300,
          useNativeDriver: false,
        }),
        Animated.timing(sonarOpacity, {
          toValue: 0,
          duration: 1300,
          useNativeDriver: false,
        }),
      ]),
    );

    const makeEqLoop = (val: Animated.Value, duration: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: 1,
            duration,
            useNativeDriver: false,
          }),
          Animated.timing(val, {
            toValue: 0.25,
            duration,
            useNativeDriver: false,
          }),
        ]),
      );

    const eqLoops = [
      makeEqLoop(eqBar1, 210),
      makeEqLoop(eqBar2, 310),
      makeEqLoop(eqBar3, 250),
      makeEqLoop(eqBar4, 180),
    ];

    sonarLoop.start();
    eqLoops.forEach(l => l.start());

    return () => {
      sonarLoop.stop();
      eqLoops.forEach(l => l.stop());
    };
  }, [showVoiceoverFx, reduceMotion, sonarRadius, sonarOpacity, eqBar1, eqBar2, eqBar3, eqBar4]);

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
        {showVoiceoverFx ? (
          <View style={styles.voiceoverHudBadge}>
            <View style={styles.eqRow}>
              {[eqBar1, eqBar2, eqBar3, eqBar4].map((bar, idx) => (
                <Animated.View
                  key={idx}
                  style={[
                    styles.eqBar,
                    {
                      height: bar.interpolate({
                        inputRange: [0, 1],
                        outputRange: [4, 14],
                      }),
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.voiceoverHudText}>VOICEOVER</Text>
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

          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 300 400"
            preserveAspectRatio="xMidYMid meet"
            style={StyleSheet.absoluteFill}>
            {showVoiceoverFx && !reduceMotion ? (
              <AnimatedCircle
                cx={selectedRegion.cx}
                cy={selectedRegion.cy}
                r={sonarRadius}
                fill="none"
                stroke={colors.highlight}
                strokeWidth={2.5}
                opacity={sonarOpacity}
              />
            ) : null}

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
                  {isSelected ? (
                    <AnimatedCircle
                      cx={region.cx}
                      cy={region.cy}
                      r={24}
                      fill="rgba(217, 119, 6, 0.22)"
                      stroke={colors.highlight}
                      strokeWidth={3}
                      opacity={glowAnim}
                    />
                  ) : null}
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
                  {isSelected ? (
                    <AnimatedCircle
                      cx={cx}
                      cy={cy}
                      r={24}
                      fill="rgba(217, 119, 6, 0.22)"
                      stroke={colors.highlight}
                      strokeWidth={3}
                      opacity={glowAnim}
                    />
                  ) : null}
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
                y={(((loc.mapY ?? 250) / 500) * svgSize.height)}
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
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderRightWidth: 1,
    borderRightColor: colors.border,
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
    backgroundColor: 'rgba(255, 179, 0, 0.16)',
    borderColor: colors.highlight,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 6,
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 14,
    gap: 2,
  },
  eqBar: {
    width: 3,
    borderRadius: 1.5,
    backgroundColor: colors.highlight,
  },
  voiceoverHudText: {
    color: colors.highlight,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.7,
  },
  legendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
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
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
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
    color: colors.textMuted,
    fontSize: typography.label,
  },
  resetStationButton: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  resetStationText: {
    color: colors.accentGlow,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
  },
});

export default AircraftOutline;

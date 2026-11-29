import React, {useEffect, useRef, useState} from 'react';
import {
  Animated,
  LayoutChangeEvent,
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
import LocationMarker from '../LocationMarker/LocationMarker';
import {Location} from '../../store/contentStore';
import {useSettingsStore} from '../../store/settingsStore';
import {colors, getLocationColor} from '../../theme/colors';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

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

const REGIONS: RegionDefinition[] = [
  {id: 'nose', shortLabel: 'NOS', title: 'Nose & Radar', cx: 150, cy: 50},
  {id: 'cockpit', shortLabel: 'CPT', title: 'Flight Cockpit', cx: 150, cy: 120},
  {id: 'wingPort', shortLabel: 'PRT', title: 'Port Wing', cx: 55, cy: 190},
  {id: 'wingStbd', shortLabel: 'STB', title: 'Starboard Wing', cx: 245, cy: 190},
  {id: 'fuselage', shortLabel: 'FUS', title: 'Centre Fuselage', cx: 150, cy: 280},
  {id: 'tail', shortLabel: 'TAIL', title: 'Tail Assembly', cx: 150, cy: 430},
];

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function hexToRgba(hex: string, alpha: number): string {
  const sanitized = hex.replace('#', '');
  const fullHex =
    sanitized.length === 3
      ? sanitized
          .split('')
          .map(ch => ch + ch)
          .join('')
      : sanitized;
  const r = parseInt(fullHex.substring(0, 2), 16) || 30;
  const g = parseInt(fullHex.substring(2, 4), 16) || 144;
  const b = parseInt(fullHex.substring(4, 6), 16) || 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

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
  const lastTapRef = useRef<{id: string; time: number}>({id: '', time: 0});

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

  const noseOpacity = useRef(new Animated.Value(1)).current;
  const cockpitOpacity = useRef(new Animated.Value(1)).current;
  const wingPortOpacity = useRef(new Animated.Value(1)).current;
  const wingStbdOpacity = useRef(new Animated.Value(1)).current;
  const fuselageOpacity = useRef(new Animated.Value(1)).current;
  const tailOpacity = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;

  const sonarRadius = useRef(new Animated.Value(14)).current;
  const sonarOpacity = useRef(new Animated.Value(0)).current;
  const thrusterGlow = useRef(new Animated.Value(0.35)).current;
  const eqBar1 = useRef(new Animated.Value(0.3)).current;
  const eqBar2 = useRef(new Animated.Value(0.7)).current;
  const eqBar3 = useRef(new Animated.Value(0.5)).current;
  const eqBar4 = useRef(new Animated.Value(0.9)).current;

  const animatedMap = useRef<Record<RegionId, Animated.Value>>({
    nose: noseOpacity,
    cockpit: cockpitOpacity,
    wingPort: wingPortOpacity,
    wingStbd: wingStbdOpacity,
    fuselage: fuselageOpacity,
    tail: tailOpacity,
  }).current;

  const prevSelectedRef = useRef<string>(selectedLocation);

  useEffect(() => {
    const regionIds: RegionId[] = [
      'nose',
      'cockpit',
      'wingPort',
      'wingStbd',
      'fuselage',
      'tail',
    ];
    let assignedLoop: Animated.CompositeAnimation | null = null;

    for (const id of regionIds) {
      if (id === assignedLocation) {
        const val = animatedMap[id];
        val.setValue(0.5);
        assignedLoop = Animated.loop(
          Animated.sequence([
            Animated.timing(val, {
              toValue: 1.0,
              duration: 1500,
              useNativeDriver: false,
            }),
            Animated.timing(val, {
              toValue: 0.5,
              duration: 1500,
              useNativeDriver: false,
            }),
          ]),
        );
        assignedLoop.start();
      } else if (id === selectedLocation) {
        animatedMap[id].setValue(1.0);
      } else {
        animatedMap[id].setValue(1.0);
      }
    }

    return () => {
      if (assignedLoop) {
        assignedLoop.stop();
      }
    };
  }, [assignedLocation, animatedMap, selectedLocation]);

  useEffect(() => {
    const targetId = selectedLocation as RegionId;
    const animVal = animatedMap[targetId];
    if (!animVal) {
      return;
    }

    if (prevSelectedRef.current === selectedLocation) {
      animVal.setValue(1.0);
      return;
    }
    prevSelectedRef.current = selectedLocation;

    const blinkSequence = Animated.sequence([
      Animated.timing(animVal, {toValue: 1, duration: 150, useNativeDriver: false}),
      Animated.timing(animVal, {toValue: 0.35, duration: 150, useNativeDriver: false}),
      Animated.timing(animVal, {toValue: 1, duration: 150, useNativeDriver: false}),
      Animated.timing(animVal, {toValue: 0.35, duration: 150, useNativeDriver: false}),
      Animated.timing(animVal, {toValue: 1, duration: 150, useNativeDriver: false}),
    ]);

    blinkSequence.start(() => {
      animVal.setValue(1.0);
    });
  }, [selectedLocation, assignedLocation, animatedMap]);

  useEffect(() => {
    glowAnim.setValue(0.1);
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 0.55,
          duration: 600,
          useNativeDriver: false,
        }),
        Animated.timing(glowAnim, {
          toValue: 0.1,
          duration: 600,
          useNativeDriver: false,
        }),
      ]),
    );
    glowLoop.start();
    return () => glowLoop.stop();
  }, [selectedLocation, glowAnim]);

  useEffect(() => {
    if (!showVoiceoverFx) {
      sonarRadius.setValue(14);
      sonarOpacity.setValue(0);
      thrusterGlow.setValue(0);
      return;
    }

    sonarRadius.setValue(14);
    sonarOpacity.setValue(0.9);
    const sonarLoop = Animated.loop(
      Animated.parallel([
        Animated.timing(sonarRadius, {
          toValue: 56,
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

    const thrusterLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(thrusterGlow, {
          toValue: 0.95,
          duration: 240,
          useNativeDriver: false,
        }),
        Animated.timing(thrusterGlow, {
          toValue: 0.4,
          duration: 240,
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
    thrusterLoop.start();
    eqLoops.forEach(l => l.start());

    return () => {
      sonarLoop.stop();
      thrusterLoop.stop();
      eqLoops.forEach(l => l.stop());
    };
  }, [
    showVoiceoverFx,
    sonarRadius,
    sonarOpacity,
    thrusterGlow,
    eqBar1,
    eqBar2,
    eqBar3,
    eqBar4,
  ]);

  const handleSvgLayout = (event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSvgSize({width, height});
    }
  };

  const getRegionStyle = (regionId: RegionId) => {
    const isSelected = selectedLocation === regionId;
    const isAssigned = assignedLocation === regionId;
    const regionColor = getLocationColor(regionId);

    if (isSelected) {
      return {
        fill: hexToRgba(regionColor, 0.65),
        stroke: colors.highlight,
        strokeWidth: 4.0,
      };
    }
    if (isAssigned) {
      return {
        fill: hexToRgba(regionColor, 0.35),
        stroke: regionColor,
        strokeWidth: 2.5,
      };
    }
    return {
      fill: 'rgba(11, 61, 145, 0.06)',
      stroke: colors.border,
      strokeWidth: 1.5,
    };
  };

  const noseStyle = getRegionStyle('nose');
  const cockpitStyle = getRegionStyle('cockpit');
  const wingPortStyle = getRegionStyle('wingPort');
  const wingStbdStyle = getRegionStyle('wingStbd');
  const fuselageStyle = getRegionStyle('fuselage');
  const tailStyle = getRegionStyle('tail');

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
      cy: typeof dbLoc?.mapY === 'number' ? dbLoc.mapY : r.cy,
    };
  });

  const handleRegionOrNullTap = (regionId: RegionId) => {
    if (hasDbList && !locById.has(regionId)) {
      return;
    }
    handleRegionTap(regionId);
  };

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
          cy: selectedCustom.mapY ?? 250,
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

      <View style={styles.svgStage}>
        <View style={styles.svgBox} onLayout={handleSvgLayout}>
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 300 500"
            preserveAspectRatio="xMidYMid meet">
            {/* Subtle tactical centerline and wing alignment grid */}
            <Line
              x1="150"
              y1="14"
              x2="150"
              y2="486"
              stroke="rgba(11, 61, 145, 0.16)"
              strokeWidth="1"
              strokeDasharray="4,6"
            />
            <Line
              x1="8"
              y1="220"
              x2="292"
              y2="220"
              stroke="rgba(11, 61, 145, 0.12)"
              strokeWidth="1"
              strokeDasharray="4,6"
            />

            {/* 1. Nose & Radar */}
            <AnimatedG
              opacity={noseOpacity}
              onPress={() => handleRegionTap('nose')}>
              <AnimatedPath
                d="M 150 22 C 162 24, 171 48, 173 82 L 127 82 C 129 48, 138 24, 150 22 Z"
                fill={noseStyle.fill}
                stroke={noseStyle.stroke}
                strokeWidth={noseStyle.strokeWidth}
              />
              <Path
                d="M 136 52 Q 150 46 164 52"
                fill="none"
                stroke={noseStyle.stroke}
                strokeWidth={1}
                opacity={0.7}
              />
            </AnimatedG>

            {/* 2. Flight Cockpit */}
            <AnimatedG
              opacity={cockpitOpacity}
              onPress={() => handleRegionTap('cockpit')}>
              <AnimatedPath
                d="M 127 82 L 173 82 C 176 105, 176 128, 175 148 L 125 148 C 124 128, 124 105, 127 82 Z"
                fill={cockpitStyle.fill}
                stroke={cockpitStyle.stroke}
                strokeWidth={cockpitStyle.strokeWidth}
              />
              <Path
                d="M 134 98 C 142 90, 158 90, 166 98 L 163 114 C 154 110, 146 110, 137 114 Z"
                fill="rgba(61, 171, 255, 0.22)"
                stroke={cockpitStyle.stroke}
                strokeWidth={1.1}
              />
            </AnimatedG>

            {/* 3. Port Wing & Engines 1-2 */}
            <AnimatedG
              opacity={wingPortOpacity}
              onPress={() => handleRegionTap('wingPort')}>
              <AnimatedPath
                d="M 125 150 L 14 234 L 14 256 L 44 252 L 125 242 Z"
                fill={wingPortStyle.fill}
                stroke={wingPortStyle.stroke}
                strokeWidth={wingPortStyle.strokeWidth}
              />
              {/* Engine 1 (Outer Port Nacelle) */}
              <AnimatedPath
                d="M 48 180 C 48 172, 62 172, 62 180 L 63 226 C 63 232, 47 232, 47 226 Z"
                fill={wingPortStyle.fill}
                stroke={wingPortStyle.stroke}
                strokeWidth={wingPortStyle.strokeWidth}
              />
              {/* Engine 2 (Inner Port Nacelle) */}
              <AnimatedPath
                d="M 86 164 C 86 156, 102 156, 102 164 L 103 212 C 103 218, 85 218, 85 212 Z"
                fill={wingPortStyle.fill}
                stroke={wingPortStyle.stroke}
                strokeWidth={wingPortStyle.strokeWidth}
              />
            </AnimatedG>

            {/* 4. Starboard Wing & Engines 3-4 */}
            <AnimatedG
              opacity={wingStbdOpacity}
              onPress={() => handleRegionTap('wingStbd')}>
              <AnimatedPath
                d="M 175 150 L 286 234 L 286 256 L 256 252 L 175 242 Z"
                fill={wingStbdStyle.fill}
                stroke={wingStbdStyle.stroke}
                strokeWidth={wingStbdStyle.strokeWidth}
              />
              {/* Engine 3 (Inner Starboard Nacelle) */}
              <AnimatedPath
                d="M 198 164 C 198 156, 214 156, 214 164 L 215 212 C 215 218, 197 218, 197 212 Z"
                fill={wingStbdStyle.fill}
                stroke={wingStbdStyle.stroke}
                strokeWidth={wingStbdStyle.strokeWidth}
              />
              {/* Engine 4 (Outer Starboard Nacelle) */}
              <AnimatedPath
                d="M 238 180 C 238 172, 252 172, 252 180 L 253 226 C 253 232, 237 232, 237 226 Z"
                fill={wingStbdStyle.fill}
                stroke={wingStbdStyle.stroke}
                strokeWidth={wingStbdStyle.strokeWidth}
              />
            </AnimatedG>

            {/* 5. Centre Fuselage */}
            <AnimatedG
              opacity={fuselageOpacity}
              onPress={() => handleRegionTap('fuselage')}>
              <AnimatedPath
                d="M 125 148 L 175 148 L 175 338 C 175 358, 170 374, 165 386 L 135 386 C 130 374, 125 358, 125 338 Z"
                fill={fuselageStyle.fill}
                stroke={fuselageStyle.stroke}
                strokeWidth={fuselageStyle.strokeWidth}
              />
              <Path
                d="M 138 255 L 162 255 L 162 325 L 138 325 Z"
                fill="none"
                stroke={fuselageStyle.stroke}
                strokeWidth={1}
                strokeDasharray="3,3"
                opacity={0.75}
              />
            </AnimatedG>

            {/* 6. Tail & Empennage */}
            <AnimatedG
              opacity={tailOpacity}
              onPress={() => handleRegionTap('tail')}>
              <AnimatedPath
                d="M 135 386 L 165 386 L 156 468 C 154 476, 146 476, 144 468 Z"
                fill={tailStyle.fill}
                stroke={tailStyle.stroke}
                strokeWidth={tailStyle.strokeWidth}
              />
              {/* Port Horizontal Stabilizer */}
              <AnimatedPath
                d="M 139 412 L 80 456 L 80 468 L 143 450 Z"
                fill={tailStyle.fill}
                stroke={tailStyle.stroke}
                strokeWidth={tailStyle.strokeWidth}
              />
              {/* Starboard Horizontal Stabilizer */}
              <AnimatedPath
                d="M 161 412 L 220 456 L 220 468 L 157 450 Z"
                fill={tailStyle.fill}
                stroke={tailStyle.stroke}
                strokeWidth={tailStyle.strokeWidth}
              />
              {/* Vertical Stabilizer Spine */}
              <Path
                d="M 148 396 L 152 396 L 151 470 L 149 470 Z"
                fill={tailStyle.stroke}
              />
            </AnimatedG>

            {/* Voiceover Gimmick FX: Sonar Beacon + 4-Engine Thruster Plumes + Nose Radar Sweep */}
            {showVoiceoverFx ? (
              <G>
                {/* 4-Engine Exhaust Afterburner Plumes */}
                {[
                  'M 49 230 L 55 266 L 61 230 Z',
                  'M 88 216 L 94 254 L 100 216 Z',
                  'M 200 216 L 206 254 L 212 216 Z',
                  'M 239 230 L 245 266 L 251 230 Z',
                ].map((plumePath, idx) => (
                  <AnimatedPath
                    key={`plume_${idx}`}
                    d={plumePath}
                    fill={colors.highlight}
                    opacity={thrusterGlow}
                  />
                ))}

                {/* Nose Radar Sweep Cone when Nose is narrated */}
                {selectedLocation === 'nose' ? (
                  <AnimatedPath
                    d="M 150 22 L 118 2 L 182 2 Z"
                    fill={colors.nose}
                    opacity={thrusterGlow}
                  />
                ) : null}

                {/* Expanding Radar Sonar Beacon around Narrated Region */}
                <AnimatedCircle
                  cx={selectedRegion.cx}
                  cy={selectedRegion.cy}
                  r={sonarRadius}
                  fill="none"
                  stroke={colors.highlight}
                  strokeWidth={2.2}
                  opacity={sonarOpacity}
                />
              </G>
            ) : null}

            {/* Base SVG Circle Markers (always present immediately on initial render) */}
            {effectiveRegions.map(region => {
              const isSelected = selectedLocation === region.id;
              const isAssigned = assignedLocation === region.id;
              const regionColor = getLocationColor(region.id);
              const fill = isSelected
                ? colors.highlight
                : isAssigned
                  ? regionColor
                  : '#475569';
              return (
                <G
                  key={region.id}
                  onPress={() => handleRegionOrNullTap(region.id)}>
                  {isSelected ? (
                    <AnimatedCircle
                      cx={region.cx}
                      cy={region.cy}
                      r={28}
                      fill="none"
                      stroke={colors.highlight}
                      strokeWidth={3}
                      opacity={glowAnim}
                    />
                  ) : null}
                  <Circle
                    cx={region.cx}
                    cy={region.cy}
                    r={isSelected ? 18 : 12}
                    fill={fill}
                    stroke={isSelected ? '#FFFFFF' : colors.border}
                    strokeWidth={isSelected ? 3.0 : 1.2}
                  />
                  <SvgText
                    x={region.cx}
                    y={region.cy + 3}
                    fill="#FFFFFF"
                    fontSize={isSelected ? '10' : '8'}
                    fontWeight="700"
                    textAnchor="middle">
                    {region.shortLabel}
                  </SvgText>
                </G>
              );
            })}

            {/* Custom admin-added locations pinned on the jet silhouette */}
            {mappedCustomLocations.map(loc => {
              const cx = loc.mapX ?? 150;
              const cy = loc.mapY ?? 250;
              const isSelected = selectedLocation === loc._id;
              const isAssigned = assignedLocation === loc._id;
              const locColor = getLocationColor(loc._id);
              const shortLabel = loc.title.slice(0, 4).toUpperCase();
              return (
                <G
                  key={loc._id}
                  onPress={() => handleRegionTap(loc._id)}>
                  {isSelected ? (
                    <AnimatedCircle
                      cx={cx}
                      cy={cy}
                      r={28}
                      fill="none"
                      stroke={colors.highlight}
                      strokeWidth={3}
                      opacity={glowAnim}
                    />
                  ) : null}
                  <Circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 18 : 13}
                    fill={
                      isSelected
                        ? colors.highlight
                        : isAssigned
                          ? locColor
                          : '#0B3D91'
                    }
                    stroke="#FFFFFF"
                    strokeWidth={isSelected ? 3 : 1.5}
                  />
                  <SvgText
                    x={cx}
                    y={cy + 3}
                    fill="#FFFFFF"
                    fontSize={isSelected ? '9' : '7.5'}
                    fontWeight="700"
                    textAnchor="middle">
                    {shortLabel}
                  </SvgText>
                </G>
              );
            })}
          </Svg>

          {/* Interactive animated RN marker overlays aligned to SVG coordinates */}
          {svgSize.width > 0 &&
            svgSize.height > 0 &&
            effectiveRegions.map(region => (
              <LocationMarker
                key={`marker_${region.id}`}
                id={region.id}
                label={region.shortLabel}
                x={(region.cx / 300) * svgSize.width}
                y={(region.cy / 500) * svgSize.height}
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
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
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
  svgStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
  },
  svgBox: {
    height: '100%',
    maxWidth: '100%',
    aspectRatio: 300 / 500,
    position: 'relative',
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

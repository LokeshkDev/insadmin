import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import Svg, {Circle, G, Line, Path} from 'react-native-svg';

export interface NavalJetBackdropProps {
  opacity?: number;
}

/**
 * Full-screen subtle 4-engine Naval Jet + INS Rajali watermark backdrop
 * rendered behind visitor and admin screens.
 */
const NavalJetBackdrop: React.FC<NavalJetBackdropProps> = ({opacity = 0.08}) => {
  return (
    <View pointerEvents="none" style={styles.container}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMid slice">
        <G opacity={opacity}>
          {/* Subtle tactical horizon rings */}
          <Circle
            cx="600"
            cy="360"
            r="290"
            fill="none"
            stroke="#0B3D91"
            strokeWidth="2"
            strokeDasharray="10,10"
          />
          <Circle
            cx="600"
            cy="360"
            r="210"
            fill="none"
            stroke="#0B3D91"
            strokeWidth="1.5"
          />
          <Line
            x1="80"
            y1="360"
            x2="1120"
            y2="360"
            stroke="#0B3D91"
            strokeWidth="1.2"
            strokeDasharray="8,8"
          />

          {/* 4-Engine Navy Jet Silhouette (angled sweep) */}
          <G transform="translate(600, 360) rotate(-22) translate(-150, -250) scale(1.25)">
            {/* Fuselage + Nose */}
            <Path
              d="M 150 18 C 164 22, 174 52, 175 96 L 175 348 C 175 372, 168 394, 158 468 C 154 478, 146 478, 142 468 C 132 394, 125 372, 125 348 L 125 96 C 126 52, 136 22, 150 18 Z"
              fill="#0B3D91"
            />
            {/* Port Wing + Engines 1 & 2 */}
            <Path
              d="M 125 152 L 10 236 L 10 258 L 44 252 L 125 242 Z"
              fill="#0B3D91"
            />
            <Path
              d="M 46 176 C 46 168, 62 168, 62 176 L 63 230 C 63 236, 45 236, 45 230 Z"
              fill="#0B2545"
            />
            <Path
              d="M 86 160 C 86 152, 102 152, 102 160 L 103 216 C 103 222, 85 222, 85 216 Z"
              fill="#0B2545"
            />
            {/* Starboard Wing + Engines 3 & 4 */}
            <Path
              d="M 175 152 L 290 236 L 290 258 L 256 252 L 175 242 Z"
              fill="#0B3D91"
            />
            <Path
              d="M 198 160 C 198 152, 214 152, 214 160 L 215 216 C 215 222, 197 222, 197 216 Z"
              fill="#0B2545"
            />
            <Path
              d="M 238 176 C 238 168, 254 168, 254 176 L 255 230 C 255 236, 237 236, 237 230 Z"
              fill="#0B2545"
            />
            {/* Tail Stabilizers */}
            <Path
              d="M 138 412 L 76 458 L 76 470 L 143 450 Z"
              fill="#0B3D91"
            />
            <Path
              d="M 162 412 L 224 458 L 224 470 L 157 450 Z"
              fill="#0B3D91"
            />
          </G>
        </G>
      </Svg>

      <View style={styles.watermarkFooter}>
        <Text style={styles.watermarkText}>
          INS RAJALI · INDIAN NAVAL AIR STATION
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  watermarkFooter: {
    position: 'absolute',
    bottom: 10,
    right: 18,
    opacity: 0.18,
  },
  watermarkText: {
    color: '#0B3D91',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
  },
});

export default NavalJetBackdrop;

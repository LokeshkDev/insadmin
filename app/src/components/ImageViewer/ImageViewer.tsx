import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

export interface ImageViewerItem {
  _id?: string;
  localPath: string;
  caption?: string;
}

export interface ImageViewerProps {
  visible: boolean;
  images: ImageViewerItem[];
  initialIndex: number;
  onClose: () => void;
  title?: string;
  isAutoReading?: boolean;
  onStopAudio?: () => void;
}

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

const ImageViewer: React.FC<ImageViewerProps> = ({
  visible,
  images,
  initialIndex,
  onClose,
  title,
  isAutoReading = false,
  onStopAudio,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const scaleAnim = useRef(new Animated.Value(0.94)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => setReduceMotion(v))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (visible) {
      const clamped = Math.max(
        0,
        Math.min(initialIndex, Math.max(0, images.length - 1)),
      );
      setCurrentIndex(clamped);
      if (reduceMotion) {
        opacityAnim.setValue(1);
        scaleAnim.setValue(1);
      } else {
        opacityAnim.setValue(0);
        scaleAnim.setValue(0.94);
        Animated.parallel([
          Animated.timing(opacityAnim, {
            toValue: 1,
            duration: 220,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(scaleAnim, {
            toValue: 1,
            duration: 240,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      }
    }
  }, [visible, initialIndex, images.length, opacityAnim, scaleAnim, reduceMotion]);

  const handleAnimatedClose = () => {
    if (reduceMotion) {
      onClose();
      return;
    }
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 0,
        duration: 170,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 0.94,
        duration: 170,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  };

  const currentImage = images[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < images.length - 1;

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      supportedOrientations={['landscape']}
      statusBarTranslucent={true}
      onRequestClose={handleAnimatedClose}>
      <Animated.View style={[styles.overlay, {opacity: opacityAnim}]}>
        {/* Tap-outside backdrop */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleAnimatedClose}
          accessibilityLabel="Close image lightbox"
        />
        <Animated.View
          style={[
            styles.modalInner,
            {transform: [{scale: scaleAnim}]},
          ]}>
        <View style={styles.topBar}>
          <View style={styles.titleRow}>
            {title ? (
              <View style={styles.breadcrumbRow}>
                {title.split(' › ').map((segment, idx, arr) => (
                  <React.Fragment key={`${segment}_${idx}`}>
                    <Text
                      style={[
                        styles.breadcrumbSegment,
                        idx === arr.length - 1 && styles.breadcrumbLast,
                      ]}
                      numberOfLines={1}>
                      {segment}
                    </Text>
                    {idx < arr.length - 1 ? (
                      <Text style={styles.breadcrumbSep}> › </Text>
                    ) : null}
                  </React.Fragment>
                ))}
              </View>
            ) : null}
            {isAutoReading ? (
              <View style={styles.autoReadPill}>
                <Text style={styles.autoReadText}>
                  🎙️ NARRATING · AUTO-CLOSES WHEN COMPLETE
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.topActions}>
            {isAutoReading && onStopAudio ? (
              <TouchableOpacity
                onPress={onStopAudio}
                style={styles.stopAudioBtn}
                activeOpacity={0.75}>
                <Text style={styles.stopAudioText}>⏹ Stop & Close</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={handleAnimatedClose}
              style={styles.closeButton}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Close image viewer">
              <Text style={styles.closeIcon}>✕</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.viewerRow}>
          {images.length > 1 ? (
            <TouchableOpacity
              onPress={() => hasPrev && setCurrentIndex(i => i - 1)}
              disabled={!hasPrev}
              style={[styles.navArrow, !hasPrev && styles.navArrowDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Previous image">
              <Text style={styles.navArrowText}>◀</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.arrowSpacer} />
          )}

          <View style={styles.imageFrame}>
            {currentImage ? (
              <Image
                source={{uri: normalizeImageUri(currentImage.localPath)}}
                style={styles.image}
                resizeMode="contain"
              />
            ) : (
              <Text style={styles.emptyText}>Image unavailable</Text>
            )}
          </View>

          {images.length > 1 ? (
            <TouchableOpacity
              onPress={() => hasNext && setCurrentIndex(i => i + 1)}
              disabled={!hasNext}
              style={[styles.navArrow, !hasNext && styles.navArrowDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Next image">
              <Text style={styles.navArrowText}>▶</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.arrowSpacer} />
          )}
        </View>

        <View style={styles.bottomSection}>
          {images.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbStrip}>
              {images.map((img, idx) => {
                const selected = idx === currentIndex;
                return (
                  <TouchableOpacity
                    key={img._id || `${img.localPath}_${idx}`}
                    onPress={() => setCurrentIndex(idx)}
                    style={[
                      styles.thumbItem,
                      selected && styles.thumbItemSelected,
                    ]}>
                    <Image
                      source={{uri: normalizeImageUri(img.localPath)}}
                      style={styles.thumbImg}
                      resizeMode="cover"
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

          <View style={styles.captionBar}>
            <Text style={styles.captionText} numberOfLines={2}>
              {currentImage?.caption || 'Museum Exhibit Photograph'}
            </Text>
            {images.length > 1 ? (
              <Text style={styles.counterText}>
                {currentIndex + 1} / {images.length}
              </Text>
            ) : null}
          </View>
        </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(11, 24, 48, 0.92)',
    padding: spacing.lg,
  },
  modalInner: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: typography.headingSM,
    fontWeight: typography.fontWeightBold,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  breadcrumbSegment: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
  },
  breadcrumbLast: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  breadcrumbSep: {
    color: colors.highlight,
    fontSize: 12,
    fontWeight: '700',
  },
  autoReadPill: {
    backgroundColor: 'rgba(217, 119, 6, 0.25)',
    borderColor: colors.highlight,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  autoReadText: {
    color: '#FCD34D',
    fontSize: typography.label,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.6,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stopAudioBtn: {
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.error,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopAudioText: {
    color: '#FFFFFF',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: typography.fontWeightBold,
  },
  viewerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginVertical: spacing.sm,
  },
  arrowSpacer: {
    width: 56,
  },
  navArrow: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowDisabled: {
    opacity: 0.3,
  },
  navArrowText: {
    color: '#FFFFFF',
    fontSize: 22,
  },
  imageFrame: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
    aspectRatio: 16 / 9,
    maxHeight: '100%',
  },
  emptyText: {
    color: '#CBD5E1',
    fontSize: typography.bodyLG,
  },
  bottomSection: {
    gap: spacing.sm,
  },
  thumbStrip: {
    gap: spacing.sm,
    paddingHorizontal: 4,
  },
  thumbItem: {
    width: 84,
    height: 54,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.7,
  },
  thumbItemSelected: {
    borderColor: colors.highlight,
    opacity: 1,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  captionBar: {
    backgroundColor: '#FFFFFF',
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  captionText: {
    flex: 1,
    color: colors.text,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightSemibold,
  },
  counterText: {
    color: colors.accent,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
});

export default ImageViewer;

import React, {useCallback, useState} from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {launchImageLibrary} from 'react-native-image-picker';
import RNFS from 'react-native-fs';
import Svg, {Circle, Line, Polygon} from 'react-native-svg';
import {AdminStackParamList} from '../navigation/AdminNavigator';
import {
  deleteImage,
  getAllInfoPoints,
  getImages,
  upsertImage,
} from '../services/db/realmQueries';
import {ImageItem, InfoPoint, useContentStore} from '../store/contentStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';
import {splitSentences} from '../utils/sentenceSplitter';

type Props = StackScreenProps<AdminStackParamList, 'AdminImages'>;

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

const AdminImageScreen: React.FC<Props> = ({route}) => {
  const [infoPoints, setInfoPoints] = useState<InfoPoint[]>([]);
  const [selectedInfoPointId, setSelectedInfoPointId] = useState(
    route.params?.infoPointId || '',
  );
  const [images, setImages] = useState<ImageItem[]>([]);

  const [captionModalOpen, setCaptionModalOpen] = useState(false);
  const [editingImage, setEditingImage] = useState<ImageItem | null>(null);
  const [captionInput, setCaptionInput] = useState('');
  const [linkedSentenceInput, setLinkedSentenceInput] = useState('');
  const [linkedEndSentenceInput, setLinkedEndSentenceInput] = useState('');
  const [autoCloseInput, setAutoCloseInput] = useState(true);
  const [highlightBox, setHighlightBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [highlightLabelInput, setHighlightLabelInput] = useState('');
  const [previewBoxSize, setPreviewBoxSize] = useState({w: 1, h: 1});
  const bumpContentRevision = useContentStore(
    state => state.bumpContentRevision,
  );

  const refreshImages = useCallback(() => {
    const allPts = getAllInfoPoints();
    setInfoPoints(allPts);
    const activeId = selectedInfoPointId || allPts[0]?._id || '';
    if (activeId && activeId !== selectedInfoPointId) {
      setSelectedInfoPointId(activeId);
    }
    if (activeId) {
      setImages(getImages(activeId));
    } else {
      setImages([]);
    }
  }, [selectedInfoPointId]);

  useFocusEffect(
    useCallback(() => {
      refreshImages();
    }, [refreshImages]),
  );

  const handleAddImage = async () => {
    if (!selectedInfoPointId) {
      Alert.alert('Select Topic', 'Select an information point first.');
      return;
    }

    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
      });

      if (result.didCancel || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      if (!asset.uri) {
        Alert.alert('Image Error', 'Selected image has no readable URI.');
        return;
      }

      const sourcePath = asset.uri.startsWith('file://')
        ? decodeURIComponent(asset.uri.replace(/^file:\/\//, ''))
        : asset.uri;

      const mediaDir = `${RNFS.DocumentDirectoryPath}/museum_media`;
      await RNFS.mkdir(mediaDir);

      const ext = asset.fileName?.split('.').pop() || 'jpg';
      const destPath = `${mediaDir}/exhibit_${Date.now()}.${ext}`;
      await RNFS.copyFile(sourcePath, destPath);

      const created = upsertImage({
        infoPointId: selectedInfoPointId,
        localPath: destPath,
        caption: asset.fileName || 'Museum Exhibit Image',
      });

      setEditingImage(created);
      setCaptionInput(created.caption || '');
      setLinkedSentenceInput('');
      setLinkedEndSentenceInput('');
      setAutoCloseInput(true);
      setHighlightBox(null);
      setHighlightLabelInput('');
      setCaptionModalOpen(true);
      bumpContentRevision();
      refreshImages();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not import selected image.';
      Alert.alert('Import Failed', msg);
    }
  };

  const openCaptionEditor = (img: ImageItem) => {
    setEditingImage(img);
    setCaptionInput(img.caption || '');
    setLinkedSentenceInput(
      img.linkedSentenceIndex ? String(img.linkedSentenceIndex) : '',
    );
    setLinkedEndSentenceInput(
      img.linkedEndSentenceIndex ? String(img.linkedEndSentenceIndex) : '',
    );
    setAutoCloseInput(img.autoCloseOnEnd !== false);
    setHighlightBox(
      typeof img.highlightX === 'number' && typeof img.highlightW === 'number'
        ? {
            x: img.highlightX,
            y: img.highlightY ?? 0.35,
            w: img.highlightW,
            h: img.highlightH ?? 0.24,
          }
        : null,
    );
    setHighlightLabelInput(img.highlightLabel || '');
    setCaptionModalOpen(true);
  };

  const saveCaption = () => {
    if (!editingImage) {
      return;
    }
    const parsedSentence = parseInt(linkedSentenceInput.trim(), 10);
    const linkedIdx =
      !Number.isNaN(parsedSentence) && parsedSentence > 0
        ? parsedSentence
        : null;
    const parsedEndSentence = parseInt(linkedEndSentenceInput.trim(), 10);
    const linkedEndIdx =
      linkedIdx &&
      !Number.isNaN(parsedEndSentence) &&
      parsedEndSentence >= linkedIdx
        ? parsedEndSentence
        : null;

    upsertImage({
      _id: editingImage._id,
      infoPointId: editingImage.infoPointId,
      localPath: editingImage.localPath,
      caption: captionInput.trim(),
      displayOrder: editingImage.displayOrder,
      linkedSentenceIndex: linkedIdx,
      linkedEndSentenceIndex: linkedEndIdx,
      autoCloseOnEnd: autoCloseInput,
      highlightX: highlightBox ? highlightBox.x : null,
      highlightY: highlightBox ? highlightBox.y : null,
      highlightW: highlightBox ? highlightBox.w : null,
      highlightH: highlightBox ? highlightBox.h : null,
      highlightLabel: highlightLabelInput.trim() || null,
    });
    bumpContentRevision();
    setCaptionModalOpen(false);
    setEditingImage(null);
    refreshImages();
  };

  const selectedPoint = infoPoints.find(ip => ip._id === selectedInfoPointId);
    const selectedPointSentences = splitSentences(
    selectedPoint?.ttsText || selectedPoint?.body || '',
  );

  const confirmDelete = (img: ImageItem) => {
    Alert.alert('Delete Image', 'Remove this image from the exhibit?', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteImage(img._id);
          refreshImages();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.topStrip}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pickerTabs}>
          {infoPoints.map(ip => {
            const active = ip._id === selectedInfoPointId;
            return (
              <TouchableOpacity
                key={ip._id}
                onPress={() => setSelectedInfoPointId(ip._id)}
                style={[styles.ipPill, active && styles.ipPillActive]}>
                <Text
                  style={[
                    styles.ipPillText,
                    active && styles.ipPillTextActive,
                  ]}
                  numberOfLines={1}>
                  {ip.title}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <TouchableOpacity style={styles.addBtn} onPress={handleAddImage}>
          <Text style={styles.addBtnText}>+ Add Image</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={images}
        keyExtractor={item => item._id}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No local images attached to this information point yet. Tap "+ Add
              Image" to select a photo from device storage.
            </Text>
          </View>
        }
        renderItem={({item}) => (
          <View style={styles.imageCard}>
            <Image
              source={{uri: normalizeImageUri(item.localPath)}}
              style={styles.thumbnail}
              resizeMode="cover"
            />
            <Text style={styles.caption} numberOfLines={2}>
              {item.caption || 'No caption'}
            </Text>
            {item.linkedSentenceIndex ? (
              <View style={styles.sentenceLinkBadge}>
                <Text style={styles.sentenceLinkBadgeText}>
                  🎙 Show #{item.linkedSentenceIndex}
                  {item.linkedEndSentenceIndex && item.linkedEndSentenceIndex > item.linkedSentenceIndex
                    ? `–#${item.linkedEndSentenceIndex}`
                    : ''}
                  {item.autoCloseOnEnd === false ? ' · Manual close' : ''}
                </Text>
              </View>
            ) : null}
            {typeof item.highlightX === 'number' ? (
              <View style={styles.sentenceLinkBadge}>
                <Text style={styles.sentenceLinkBadgeText}>
                  🎯 Highlighted Part{item.highlightLabel ? `: ${item.highlightLabel}` : ''}
                </Text>
              </View>
            ) : null}
            <View style={styles.cardActions}>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => openCaptionEditor(item)}>
                <Text style={styles.smallBtnText}>Edit Caption</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallBtn, styles.deleteBtn]}
                onPress={() => confirmDelete(item)}>
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      />

      <Modal
        visible={captionModalOpen}
        transparent={true}
        animationType="fade"
        supportedOrientations={['landscape']}
        onRequestClose={() => setCaptionModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalScrollCenter}>
          <View style={styles.modalCardWide}>
            <Text style={styles.modalTitle}>Edit Image Details &amp; Highlight Part</Text>
            <Text style={styles.fieldLabel}>Caption</Text>
            <TextInput
              value={captionInput}
              onChangeText={setCaptionInput}
              style={styles.input}
              placeholder="Enter exhibit image caption"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.fieldLabel}>
              Start &amp; End Reading Sentence # (blank = manual only)
            </Text>
            <View style={styles.sentencePickerRow}>
              <TextInput
                value={linkedSentenceInput}
                onChangeText={setLinkedSentenceInput}
                keyboardType="numeric"
                style={[styles.input, styles.sentenceNumInput]}
                placeholder="Start"
                placeholderTextColor={colors.textMuted}
              />
              <TextInput
                value={linkedEndSentenceInput}
                onChangeText={setLinkedEndSentenceInput}
                keyboardType="numeric"
                style={[styles.input, styles.sentenceNumInput]}
                placeholder="End"
                placeholderTextColor={colors.textMuted}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.sentenceChipsRow}>
                <TouchableOpacity
                  style={[
                    styles.sentenceChip,
                    linkedSentenceInput === '' && styles.sentenceChipActive,
                  ]}
                  onPress={() => {
                    setLinkedSentenceInput('');
                    setLinkedEndSentenceInput('');
                  }}>
                  <Text
                    style={[
                      styles.sentenceChipText,
                      linkedSentenceInput === '' &&
                        styles.sentenceChipTextActive,
                    ]}>
                    Manual
                  </Text>
                </TouchableOpacity>
                {selectedPointSentences.map((_, idx) => {
                  const num = String(idx + 1);
                  const active = linkedSentenceInput.trim() === num;
                  return (
                    <TouchableOpacity
                      key={num}
                      style={[
                        styles.sentenceChip,
                        active && styles.sentenceChipActive,
                      ]}
                      onPress={() => setLinkedSentenceInput(num)}>
                      <Text
                        style={[
                          styles.sentenceChipText,
                          active && styles.sentenceChipTextActive,
                        ]}>
                        #{num}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {linkedSentenceInput &&
            selectedPointSentences[parseInt(linkedSentenceInput, 10) - 1] ? (
              <Text style={styles.sentencePreview} numberOfLines={2}>
                "{selectedPointSentences[parseInt(linkedSentenceInput, 10) - 1]}"
              </Text>
            ) : null}

            <TouchableOpacity
              style={[
                styles.sentenceChip,
                !autoCloseInput && styles.sentenceChipActive,
              ]}
              onPress={() => setAutoCloseInput(prev => !prev)}>
              <Text
                style={[
                  styles.sentenceChipText,
                  !autoCloseInput && styles.sentenceChipTextActive,
                ]}>
                {autoCloseInput
                  ? 'Close Rule: Auto-close after End Sentence (Tap to make Manual Close)'
                  : 'Close Rule: Keep Open until User Closes (Optional Close)'}
              </Text>
            </TouchableOpacity>

            <View style={styles.hlHeaderRow}>
              <Text style={styles.fieldLabel}>
                Tap Image to Mark Highlighted Part
              </Text>
              {highlightBox ? (
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={() => setHighlightBox(null)}>
                  <Text style={styles.smallBtnText}>Clear Box</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {editingImage ? (
              <Pressable
                onLayout={e => {
                  const {width, height} = e.nativeEvent.layout;
                  if (width > 0 && height > 0) {
                    setPreviewBoxSize({w: width, h: height});
                  }
                }}
                onPress={e => {
                  const {locationX, locationY} = e.nativeEvent;
                  const nx = locationX / Math.max(1, previewBoxSize.w);
                  const ny = locationY / Math.max(1, previewBoxSize.h);
                  const boxW = 0.26;
                  const boxH = 0.26;
                  setHighlightBox({
                    x: Math.max(0, Math.min(1 - boxW, nx - boxW / 2)),
                    y: Math.max(0, Math.min(1 - boxH, ny - boxH / 2)),
                    w: boxW,
                    h: boxH,
                  });
                }}
                style={styles.hlStage}>
                <Image
                  source={{uri: normalizeImageUri(editingImage.localPath)}}
                  style={styles.hlImg}
                  resizeMode="contain"
                />
                {highlightBox ? (
                  <>
                    <View
                      pointerEvents="none"
                      style={[
                        styles.hlOverlayBox,
                        {
                          left: `${highlightBox.x * 100}%`,
                          top: `${highlightBox.y * 100}%`,
                          width: `${highlightBox.w * 100}%`,
                          height: `${highlightBox.h * 100}%`,
                        },
                      ]}
                    />
                    {(() => {
                      const w = Math.max(1, previewBoxSize.w);
                      const h = Math.max(1, previewBoxSize.h);
                      const cx = (highlightBox.x + highlightBox.w / 2) * w;
                      const cy = (highlightBox.y + highlightBox.h / 2) * h;
                      const fromBelow = highlightBox.y < 0.24;
                      const tipY = fromBelow
                        ? Math.min(h - 6, (highlightBox.y + highlightBox.h) * h + 2)
                        : Math.max(6, highlightBox.y * h - 2);
                      const tailY = fromBelow ? Math.min(h - 4, tipY + 34) : Math.max(4, tipY - 34);
                      const tailX = cx < w / 2 ? Math.min(w - 10, cx + 16) : Math.max(10, cx - 16);
                      const angle = Math.atan2(tipY - tailY, cx - tailX);
                      const headLen = 11;
                      const p1x = cx - headLen * Math.cos(angle - Math.PI / 6);
                      const p1y = tipY - headLen * Math.sin(angle - Math.PI / 6);
                      const p2x = cx - headLen * Math.cos(angle + Math.PI / 6);
                      const p2y = tipY - headLen * Math.sin(angle + Math.PI / 6);
                      return (
                        <Svg
                          width={w}
                          height={h}
                          style={StyleSheet.absoluteFill}
                          pointerEvents="none">
                          <Line
                            x1={tailX}
                            y1={tailY}
                            x2={cx}
                            y2={tipY}
                            stroke="#0B1F3A"
                            strokeWidth={6}
                            strokeLinecap="round"
                          />
                          <Line
                            x1={tailX}
                            y1={tailY}
                            x2={cx}
                            y2={tipY}
                            stroke="#F59E0B"
                            strokeWidth={3}
                            strokeLinecap="round"
                          />
                          <Polygon
                            points={`${cx},${tipY} ${p1x},${p1y} ${p2x},${p2y}`}
                            fill="#F59E0B"
                            stroke="#0B1F3A"
                            strokeWidth={1.5}
                          />
                          <Circle
                            cx={cx}
                            cy={cy}
                            r={4}
                            fill="#F59E0B"
                            stroke="#0B1F3A"
                            strokeWidth={1.5}
                          />
                        </Svg>
                      );
                    })()}
                  </>
                ) : null}
              </Pressable>
            ) : null}

            <TextInput
              value={highlightLabelInput}
              onChangeText={setHighlightLabelInput}
              style={styles.input}
              placeholder="Optional part label (e.g. Fuel Booster Pump)"
              placeholderTextColor={colors.textMuted}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setCaptionModalOpen(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={saveCaption}>
                <Text style={styles.saveBtnText}>Save Details</Text>
              </TouchableOpacity>
            </View>
          </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    padding: spacing.md,
  },
  topStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  pickerTabs: {
    gap: spacing.sm,
  },
  ipPill: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxWidth: 220,
  },
  ipPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentGlow,
  },
  ipPillText: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  ipPillTextActive: {
    color: '#FFFFFF',
  },
  addBtn: {
    backgroundColor: colors.accent,
    borderRadius: 20,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  listContent: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  gridRow: {
    gap: spacing.md,
  },
  imageCard: {
    flex: 1,
    maxWidth: '32%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
    padding: spacing.sm,
    gap: spacing.sm,
  },
  thumbnail: {
    width: '100%',
    height: 150,
    borderRadius: 8,
    backgroundColor: colors.headerBg,
  },
  caption: {
    color: colors.text,
    fontSize: typography.bodySM,
    minHeight: 38,
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  smallBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  smallBtnText: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  deleteBtn: {
    borderColor: colors.error,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
  },
  deleteBtnText: {
    color: colors.error,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 16, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: 480,
    maxWidth: '92%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalTitle: {
    color: colors.accent,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  sentenceLinkBadge: {
    backgroundColor: 'rgba(217, 119, 6, 0.14)',
    borderColor: colors.highlight,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  sentenceLinkBadgeText: {
    color: colors.highlight,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
  },
  sentencePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sentenceNumInput: {
    width: 72,
    textAlign: 'center',
  },
  sentenceChipsRow: {
    gap: 6,
    alignItems: 'center',
  },
  sentenceChip: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  sentenceChipActive: {
    backgroundColor: colors.highlight,
    borderColor: colors.highlight,
  },
  sentenceChipText: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  sentenceChipTextActive: {
    color: '#FFFFFF',
  },
  sentencePreview: {
    color: colors.textMuted,
    fontSize: typography.caption,
    fontStyle: 'italic',
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: typography.bodyMD,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
  },
  cancelBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  cancelBtnText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
  },
  saveBtn: {
    backgroundColor: colors.accent,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  modalScrollCenter: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCardWide: {
    width: 560,
    maxWidth: '94%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  hlHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  hlStage: {
    width: '100%',
    height: 190,
    backgroundColor: '#0B1F3A',
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: colors.border,
  },
  hlImg: {
    width: '100%',
    height: '100%',
  },
  hlOverlayBox: {
    position: 'absolute',
    borderWidth: 2.5,
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.24)',
    borderRadius: 6,
  },
});

export default AdminImageScreen;

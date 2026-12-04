import React, {useCallback, useState} from 'react';
import {
  ActivityIndicator,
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
import {
  ImageHighlightMark,
  ImageItem,
  InfoPoint,
  useContentStore,
} from '../store/contentStore';
import {computeHighlightArrowGeometry} from '../utils/arrowGeometry';
import {
  getImageLinkedPhrases,
  normalizeLinkedPhrases,
} from '../utils/phraseMatch';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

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
  const [linkedPhraseInput, setLinkedPhraseInput] = useState('');
  const [autoCloseInput, setAutoCloseInput] = useState(true);
  const [highlightMarks, setHighlightMarks] = useState<ImageHighlightMark[]>([]);
  const [highlightLabelInput, setHighlightLabelInput] = useState('');
  const [previewBoxSize, setPreviewBoxSize] = useState({w: 1, h: 1});
  const [uploadingImage, setUploadingImage] = useState(false);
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
    if (uploadingImage) {
      return;
    }
    if (!selectedInfoPointId) {
      Alert.alert('Select Topic', 'Select an information point first.');
      return;
    }

    setUploadingImage(true);
    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        maxWidth: 1600,
        maxHeight: 1600,
        quality: 0.8,
        includeBase64: true,
      });

      if (result.didCancel || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      if (!asset.uri && !asset.base64) {
        Alert.alert('Image Error', 'Selected image has no readable URI.');
        return;
      }

      const mediaDir = `${RNFS.DocumentDirectoryPath}/museum_media`;
      await RNFS.mkdir(mediaDir);

      const rawExt =
        asset.fileName?.split('.').pop() ||
        asset.type?.split('/').pop() ||
        'jpg';
      const ext =
        rawExt.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 5) || 'jpg';
      const destPath = `${mediaDir}/exhibit_${Date.now()}.${ext}`;
      let savedFile = false;
      if (asset.uri) {
        const sourcePath = asset.uri.startsWith('file://')
          ? decodeURIComponent(asset.uri.replace(/^file:\/\//, ''))
          : asset.uri;
        try {
          await RNFS.copyFile(sourcePath, destPath);
          savedFile = true;
        } catch {
          savedFile = false;
        }
      }
      if (!savedFile && asset.base64) {
        await RNFS.writeFile(destPath, asset.base64, 'base64');
        savedFile = true;
      }
      if (!savedFile) {
        Alert.alert('Image Error', 'Could not read the selected image file.');
        return;
      }

      const created = upsertImage({
        infoPointId: selectedInfoPointId,
        localPath: destPath,
        caption: asset.fileName || 'Museum Exhibit Image',
      });

      setEditingImage(created);
      setCaptionInput(created.caption || '');
      setLinkedPhraseInput('');
      setAutoCloseInput(true);
      setHighlightMarks([]);
      setHighlightLabelInput('');
      setCaptionModalOpen(true);
      bumpContentRevision();
      refreshImages();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not import selected image.';
      Alert.alert('Import Failed', msg);
    } finally {
      setUploadingImage(false);
    }
  };

  const openCaptionEditor = (img: ImageItem) => {
    setEditingImage(img);
    setCaptionInput(img.caption || '');
    setLinkedPhraseInput(img.linkedPhrase || '');
    setAutoCloseInput(img.autoCloseOnEnd !== false);
    const existingMarks: ImageHighlightMark[] =
      Array.isArray(img.highlightMarks) && img.highlightMarks.length > 0
        ? img.highlightMarks.map(m => ({...m}))
        : typeof img.highlightX === 'number' && typeof img.highlightW === 'number'
          ? [
              {
                x: img.highlightX,
                y: img.highlightY ?? 0.35,
                w: img.highlightW,
                h: img.highlightH ?? 0.24,
                label: img.highlightLabel || undefined,
              },
            ]
          : [];
    setHighlightMarks(existingMarks);
    setHighlightLabelInput('');
    setCaptionModalOpen(true);
  };

  const saveCaption = () => {
    if (!editingImage) {
      return;
    }

    const first = highlightMarks[0];
    const existingPhrases = getImageLinkedPhrases(editingImage);
    const typed = linkedPhraseInput.trim();
    const nextPhrases = typed
      ? normalizeLinkedPhrases([typed, ...existingPhrases.slice(1)])
      : existingPhrases.slice(1);
    upsertImage({
      _id: editingImage._id,
      infoPointId: editingImage.infoPointId,
      localPath: editingImage.localPath,
      caption: captionInput.trim(),
      displayOrder: editingImage.displayOrder,
      linkedSentenceIndex: null,
      linkedEndSentenceIndex: null,
      linkedPhrase: nextPhrases[0] || null,
      linkedPhrases: nextPhrases,
      linkedPhraseEndMode: autoCloseInput ? 'sentence' : 'manual',
      autoCloseOnEnd: autoCloseInput,
      highlightX: first ? first.x : null,
      highlightY: first ? first.y : null,
      highlightW: first ? first.w : null,
      highlightH: first ? first.h : null,
      highlightLabel: first?.label ? first.label : null,
      highlightMarks,
    });
    bumpContentRevision();
    setCaptionModalOpen(false);
    setEditingImage(null);
    refreshImages();
  };

  const confirmDelete = (img: ImageItem) => {
    Alert.alert('Delete Image', 'Remove this image from the exhibit?', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteImage(img._id);
          bumpContentRevision();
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

        <TouchableOpacity
          style={[styles.addBtn, {flexDirection: 'row', alignItems: 'center', gap: 6}]}
          disabled={uploadingImage}
          onPress={handleAddImage}>
          {uploadingImage ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : null}
          <Text style={styles.addBtnText}>
            {uploadingImage ? 'Uploading…' : '+ Add Image'}
          </Text>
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

            <View style={styles.hlHeaderRow}>
              <Text style={styles.fieldLabel}>
                Highlighted Trigger Text (opens image when read or tapped)
              </Text>
              {linkedPhraseInput.trim().length > 0 ? (
                <TouchableOpacity
                  style={[styles.smallBtn, styles.deleteBtn]}
                  onPress={() => setLinkedPhraseInput('')}>
                  <Text style={styles.deleteBtnText}>✕ Clear Text</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <TextInput
              value={linkedPhraseInput}
              onChangeText={setLinkedPhraseInput}
              style={styles.input}
              placeholder="e.g. the low-pressure fuel system"
              placeholderTextColor={colors.textMuted}
            />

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
                  ? 'Close Rule: Auto-close after reading (Tap for Manual Close)'
                  : 'Close Rule: Keep Open until User Closes (Manual Close)'}
              </Text>
            </TouchableOpacity>

            <View style={styles.hlHeaderRow}>
              <Text style={styles.fieldLabel}>
                Tap Image to Add Highlight &amp; Arrow Marks ({highlightMarks.length})
              </Text>
              {highlightMarks.length > 0 ? (
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={() => setHighlightMarks([])}>
                  <Text style={styles.smallBtnText}>Clear All</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TextInput
              value={highlightLabelInput}
              onChangeText={setHighlightLabelInput}
              style={styles.input}
              placeholder="Label for next tapped mark (optional, e.g. Fuel Booster Pump)"
              placeholderTextColor={colors.textMuted}
            />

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
                  const boxW = 0.22;
                  const boxH = 0.22;
                  const nextMark: ImageHighlightMark = {
                    x: Math.max(0, Math.min(1 - boxW, nx - boxW / 2)),
                    y: Math.max(0, Math.min(1 - boxH, ny - boxH / 2)),
                    w: boxW,
                    h: boxH,
                    label: highlightLabelInput.trim() || undefined,
                  };
                  setHighlightMarks(prev => [...prev, nextMark]);
                  setHighlightLabelInput('');
                }}
                style={styles.hlStage}>
                <Image
                  source={{uri: normalizeImageUri(editingImage.localPath)}}
                  style={styles.hlImg}
                  resizeMode="contain"
                />
                {highlightMarks.length > 0 ? (
                  <>
                    {highlightMarks.map((mark, idx) => (
                      <View
                        key={`admin_hlbox_${idx}_${mark.x}_${mark.y}`}
                        pointerEvents="none"
                        style={[
                          styles.hlOverlayBox,
                          {
                            left: `${mark.x * 100}%`,
                            top: `${mark.y * 100}%`,
                            width: `${mark.w * 100}%`,
                            height: `${mark.h * 100}%`,
                          },
                        ]}>
                        <Text style={styles.hlMarkIndexBadge}>#{idx + 1}</Text>
                      </View>
                    ))}
                    {(() => {
                      const w = Math.max(1, previewBoxSize.w);
                      const h = Math.max(1, previewBoxSize.h);
                      return (
                        <Svg
                          width={w}
                          height={h}
                          style={StyleSheet.absoluteFill}
                          pointerEvents="none">
                          {highlightMarks.map((mark, idx) => {
                            const g = computeHighlightArrowGeometry(
                              mark,
                              idx,
                              highlightMarks.length,
                              w,
                              h,
                              {headLen: 11, arrowLength: 34},
                            );
                            return (
                              <React.Fragment key={`admin_arrow_${idx}`}>
                                <Line
                                  x1={g.tailX}
                                  y1={g.tailY}
                                  x2={g.tipX}
                                  y2={g.tipY}
                                  stroke="#0B1F3A"
                                  strokeWidth={6}
                                  strokeLinecap="round"
                                />
                                <Line
                                  x1={g.tailX}
                                  y1={g.tailY}
                                  x2={g.tipX}
                                  y2={g.tipY}
                                  stroke="#F59E0B"
                                  strokeWidth={3}
                                  strokeLinecap="round"
                                />
                                <Polygon
                                  points={`${g.tipX},${g.tipY} ${g.p1x},${g.p1y} ${g.p2x},${g.p2y}`}
                                  fill="#F59E0B"
                                  stroke="#0B1F3A"
                                  strokeWidth={1.5}
                                />
                                <Circle
                                  cx={g.cx}
                                  cy={g.cy}
                                  r={4}
                                  fill="#F59E0B"
                                  stroke="#0B1F3A"
                                  strokeWidth={1.5}
                                />
                              </React.Fragment>
                            );
                          })}
                        </Svg>
                      );
                    })()}
                  </>
                ) : null}
              </Pressable>
            ) : null}

            {highlightMarks.length > 0 ? (
              <View style={styles.marksListBox}>
                {highlightMarks.map((m, idx) => {
                  const hasAngle =
                    typeof m.arrowAngle === 'number' &&
                    Number.isFinite(m.arrowAngle);
                  const curDeg = hasAngle ? Math.round(m.arrowAngle as number) : 180;
                  const stepRotate = (delta: number) => {
                    const next = (((curDeg + delta) % 360) + 360) % 360;
                    setHighlightMarks(prev =>
                      prev.map((item, i) =>
                        i === idx ? {...item, arrowAngle: next} : item,
                      ),
                    );
                  };
                  return (
                    <View key={`mark_row_${idx}`} style={styles.markRowWrap}>
                      <View style={styles.markRow}>
                        <Text style={styles.markNum}>#{idx + 1}</Text>
                        <TextInput
                          value={m.label || ''}
                          onChangeText={val =>
                            setHighlightMarks(prev =>
                              prev.map((item, i) =>
                                i === idx ? {...item, label: val} : item,
                              ),
                            )
                          }
                          style={[styles.input, styles.markLabelInput]}
                          placeholder={`Part label #${idx + 1} (optional)`}
                          placeholderTextColor={colors.textMuted}
                        />
                        <TouchableOpacity
                          style={[styles.smallBtn, styles.deleteBtn]}
                          onPress={() =>
                            setHighlightMarks(prev =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }>
                          <Text style={styles.deleteBtnText}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={styles.angleBar}>
                        <Text style={styles.angleBadge}>
                          {hasAngle ? `${curDeg}°` : 'Auto'}
                        </Text>
                        <TouchableOpacity
                          style={styles.angleBtn}
                          onPress={() => stepRotate(-45)}>
                          <Text style={styles.angleBtnText}>↺ -45°</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.angleBtn}
                          onPress={() => stepRotate(-15)}>
                          <Text style={styles.angleBtnText}>-15°</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.angleBtn}
                          onPress={() => stepRotate(15)}>
                          <Text style={styles.angleBtnText}>+15°</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.angleBtn}
                          onPress={() => stepRotate(45)}>
                          <Text style={styles.angleBtnText}>↻ +45°</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.angleBtn}
                          onPress={() =>
                            setHighlightMarks(prev =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {...item, arrowAngle: undefined}
                                  : item,
                              ),
                            )
                          }>
                          <Text style={styles.angleBtnText}>Auto</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}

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
    backgroundColor: 'rgba(245, 158, 11, 0.22)',
    borderRadius: 6,
  },
  hlMarkIndexBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#0B1F3A',
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
    overflow: 'hidden',
  },
  marksListBox: {
    gap: 8,
    marginTop: 4,
  },
  markRowWrap: {
    gap: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  markRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  angleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 32,
    flexWrap: 'wrap',
  },
  angleBadge: {
    color: colors.highlight,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    minWidth: 38,
  },
  angleBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  angleBtnText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: typography.fontWeightSemibold,
  },
  markNum: {
    color: colors.highlight,
    fontWeight: typography.fontWeightBold,
    fontSize: 12,
    width: 24,
  },
  markLabelInput: {
    flex: 1,
    paddingVertical: 6,
  },
});

export default AdminImageScreen;

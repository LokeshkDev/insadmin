import React, {useCallback, useState} from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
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

type Props = StackScreenProps<AdminStackParamList, 'AdminImages'>;

function splitPreviewSentences(text: string): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [];
  }
  const matches = clean.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g);
  return matches ? matches.map(s => s.trim()).filter(Boolean) : [clean];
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
    });
    bumpContentRevision();
    setCaptionModalOpen(false);
    setEditingImage(null);
    refreshImages();
  };

  const selectedPoint = infoPoints.find(ip => ip._id === selectedInfoPointId);
  const selectedPointSentences = splitPreviewSentences(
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
                  🎙 Show at Sentence #{item.linkedSentenceIndex}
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
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit Image Details</Text>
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
});

export default AdminImageScreen;

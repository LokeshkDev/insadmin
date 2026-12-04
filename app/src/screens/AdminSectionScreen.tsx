import React, {useCallback, useState} from 'react';
import {
  ActivityIndicator,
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
  LibraryImageEntry,
  deleteImage,
  deleteInfoPoint,
  deleteSection,
  deleteSectionImage,
  getAllLibraryImages,
  getAllSectionImages,
  getImages,
  getInfoPoints,
  getLocationById,
  getLocations,
  getSections,
  upsertImage,
  upsertInfoPoint,
  upsertSection,
  upsertSectionImage,
} from '../services/db/realmQueries';
import {ttsService} from '../services/tts/ttsService';
import {
  ImageItem,
  InfoPoint,
  Location,
  Section,
  useContentStore,
} from '../store/contentStore';
import {
  getImageLinkedPhrases,
  normalizeLinkedPhrases,
} from '../utils/phraseMatch';
import {useSettingsStore} from '../store/settingsStore';

/**
 * Picks one photo from the library, resizing large captures and falling back
 * to base64 writes when Android scoped `content://` URIs reject direct copy.
 */
async function pickAndCopyMediaAsset(
  filePrefix: string,
): Promise<{destPath: string; fileName?: string} | null> {
  const result = await launchImageLibrary({
    mediaType: 'photo',
    selectionLimit: 1,
    maxWidth: 1600,
    maxHeight: 1600,
    quality: 0.8,
    includeBase64: true,
  });
  if (result.didCancel || !result.assets || result.assets.length === 0) {
    return null;
  }
  const asset = result.assets[0];
  if (!asset.uri && !asset.base64) {
    throw new Error('Selected image has no readable URI.');
  }
  const mediaDir = `${RNFS.DocumentDirectoryPath}/museum_media`;
  await RNFS.mkdir(mediaDir);
  const rawExt =
    asset.fileName?.split('.').pop() || asset.type?.split('/').pop() || 'jpg';
  const ext =
    rawExt.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 5) || 'jpg';
  const destPath = `${mediaDir}/${filePrefix}_${Date.now()}.${ext}`;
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
    throw new Error('Could not read the selected image file.');
  }
  return {destPath, fileName: asset.fileName};
}
import {
  bodyHtmlToQuickMarkup,
  convertQuickMarkupToBodyHtml,
  stripRichMarkupToPlainText,
} from '../utils/richTextParser';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'AdminSection'>;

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

const AdminSectionScreen: React.FC<Props> = ({route, navigation}) => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const language = useSettingsStore(state => state.language);
  const bumpContentRevision = useContentStore(
    state => state.bumpContentRevision,
  );

  const [locationId, setLocationId] = useState(
    route.params?.locationId || assignedLocation || 'cockpit',
  );
  const [allLocations, setAllLocations] = useState<Location[]>([]);
  const [locationTitle, setLocationTitle] = useState('');
  const [sections, setSections] = useState<Section[]>([]);
  const [sectionImages, setSectionImages] = useState<Record<string, string>>(
    {},
  );
  const [pointsBySection, setPointsBySection] = useState<
    Record<string, InfoPoint[]>
  >({});
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(
    null,
  );
  const [uploadingSectionId, setUploadingSectionId] = useState<string | null>(
    null,
  );
  const [uploadingSectionModal, setUploadingSectionModal] = useState(false);
  const [uploadingPhraseImage, setUploadingPhraseImage] = useState(false);

  // Section modal state
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSectionId, setEditingSectionId] = useState<string | undefined>(
    undefined,
  );
  const [sectionTitleInput, setSectionTitleInput] = useState('');
  const [sectionDescInput, setSectionDescInput] = useState('');
  const [sectionOrderInput, setSectionOrderInput] = useState('1');
  const [sectionLayoutInput, setSectionLayoutInput] = useState<
    'standard' | 'accordion'
  >('standard');
  const [sectionModalImagePath, setSectionModalImagePath] = useState<string | null>(
    null,
  );
  const [sectionModalRemoveImg, setSectionModalRemoveImg] = useState(false);

  // InfoPoint modal state
  const [ipModalOpen, setIpModalOpen] = useState(false);
  const [ipTargetSectionId, setIpTargetSectionId] = useState('');
  const [editingIpId, setEditingIpId] = useState<string | undefined>(undefined);
  const [ipTitleInput, setIpTitleInput] = useState('');
  const [ipBodyInput, setIpBodyInput] = useState('');
  const [ipTtsInput, setIpTtsInput] = useState('');
  const [ipOrigBodySnapshot, setIpOrigBodySnapshot] = useState('');
  const [ipOrderInput, setIpOrderInput] = useState('1');
  const [ipImages, setIpImages] = useState<ImageItem[]>([]);
  const [markerPhraseInput, setMarkerPhraseInput] = useState('');
  const [markerAutoClose, setMarkerAutoClose] = useState(true);
  const [customPauseInput, setCustomPauseInput] = useState('');
  const [ipBodySelection, setIpBodySelection] = useState({start: 0, end: 0});

  // Existing images picker state
  const [existingImgModalOpen, setExistingImgModalOpen] = useState(false);
  const [existingImgMode, setExistingImgMode] = useState<
    'sectionModal' | 'directSection' | 'infoPoint' | null
  >(null);
  const [existingImgTargetSectionId, setExistingImgTargetSectionId] = useState<
    string | null
  >(null);
  const [existingImgLibrary, setExistingImgLibrary] = useState<
    LibraryImageEntry[]
  >([]);
  const [existingImgQuery, setExistingImgQuery] = useState('');

  const refreshData = useCallback(() => {
    setAllLocations(getLocations());
    const loc = getLocationById(locationId);
    setLocationTitle(loc?.title || locationId);

    const secs = getSections(locationId);
    setSections(secs);
    setSectionImages(getAllSectionImages());

    const grouped: Record<string, InfoPoint[]> = {};
    for (const s of secs) {
      grouped[s._id] = getInfoPoints(s._id);
    }
    setPointsBySection(grouped);

    setExpandedSectionId(prev =>
      prev && secs.some(s => s._id === prev) ? prev : secs[0]?._id ?? null,
    );
  }, [locationId]);

  useFocusEffect(
    useCallback(() => {
      refreshData();
    }, [refreshData]),
  );

  useFocusEffect(
    useCallback(() => {
      return () => {
        ttsService.stop();
      };
    }, []),
  );

  const openAddSection = () => {
    setEditingSectionId(undefined);
    setSectionTitleInput('');
    setSectionDescInput('');
    setSectionOrderInput(String(sections.length + 1));
    setSectionLayoutInput('standard');
    setSectionModalImagePath(null);
    setSectionModalRemoveImg(false);
    setSectionModalOpen(true);
  };

  const openEditSection = (sec: Section) => {
    setEditingSectionId(sec._id);
    setSectionTitleInput(sec.title);
    setSectionDescInput(sec.description || '');
    setSectionOrderInput(String(sec.displayOrder));
    setSectionLayoutInput(
      sec.layoutType === 'accordion' ? 'accordion' : 'standard',
    );
    setSectionModalImagePath(sectionImages[sec._id] || null);
    setSectionModalRemoveImg(false);
    setSectionModalOpen(true);
  };

  const switchSectionLayoutMode = (
    sec: Section,
    layoutType: 'standard' | 'accordion',
  ) => {
    upsertSection({
      _id: sec._id,
      locationId: sec.locationId,
      title: sec.title,
      description: sec.description,
      layoutType,
      displayOrder: sec.displayOrder,
    });
    bumpContentRevision();
    refreshData();
  };

  const pickImageForSectionModal = async () => {
    if (uploadingSectionModal) {
      return;
    }
    setUploadingSectionModal(true);
    try {
      const picked = await pickAndCopyMediaAsset('section_draft');
      if (!picked) {
        return;
      }
      setSectionModalImagePath(picked.destPath);
      setSectionModalRemoveImg(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not select section image.';
      Alert.alert('Image Import Failed', msg);
    } finally {
      setUploadingSectionModal(false);
    }
  };

  const saveSection = () => {
    if (!sectionTitleInput.trim()) {
      return;
    }
    const saved = upsertSection({
      _id: editingSectionId,
      locationId,
      title: sectionTitleInput.trim(),
      description: sectionDescInput.trim(),
      layoutType: sectionLayoutInput,
      displayOrder: parseInt(sectionOrderInput, 10) || 1,
    });
    if (sectionModalImagePath) {
      upsertSectionImage(saved._id, sectionModalImagePath);
    } else if (sectionModalRemoveImg) {
      deleteSectionImage(saved._id);
    }
    bumpContentRevision();
    setSectionModalOpen(false);
    setExpandedSectionId(saved._id);
    refreshData();
  };

  const pickSectionImage = async (sec: Section) => {
    if (uploadingSectionId) {
      return;
    }
    setUploadingSectionId(sec._id);
    try {
      const picked = await pickAndCopyMediaAsset(`section_${sec._id}`);
      if (!picked) {
        return;
      }
      upsertSectionImage(sec._id, picked.destPath);
      bumpContentRevision();
      refreshData();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not import selected image.';
      Alert.alert('Image Import Failed', msg);
    } finally {
      setUploadingSectionId(null);
    }
  };

  const confirmRemoveSectionImage = (sec: Section) => {
    Alert.alert(
      'Remove Section Image',
      `Remove the image for "${sec.title}"?`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            deleteSectionImage(sec._id);
            bumpContentRevision();
            refreshData();
          },
        },
      ],
    );
  };

  const confirmDeleteSection = (sec: Section) => {
    Alert.alert(
      'Delete Section',
      `Delete "${sec.title}" and all of its information points?`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteSection(sec._id);
            refreshData();
          },
        },
      ],
    );
  };

  const openAddInfoPoint = (secId: string) => {
    const count = pointsBySection[secId]?.length ?? 0;
    setIpTargetSectionId(secId);
    setEditingIpId(undefined);
    setIpTitleInput('');
    setIpBodyInput('');
    setIpTtsInput('');
    setIpOrigBodySnapshot('');
    setIpOrderInput(String(count + 1));
    setIpImages([]);
    setMarkerPhraseInput('');
    setMarkerAutoClose(true);
    setIpModalOpen(true);
  };

  const openEditInfoPoint = (ip: InfoPoint) => {
    setIpTargetSectionId(ip.sectionId);
    setEditingIpId(ip._id);
    setIpTitleInput(ip.title);
    setIpBodyInput(bodyHtmlToQuickMarkup(ip.bodyHtml, ip.body));
    setIpTtsInput(ip.ttsText);
    setIpOrigBodySnapshot((ip.body || '').trim());
    setIpOrderInput(String(ip.displayOrder));
    const loadedImgs = getImages(ip._id);
    setIpImages(loadedImgs);
    setMarkerPhraseInput(loadedImgs[0]?.linkedPhrase || '');
    setMarkerAutoClose(loadedImgs[0] ? loadedImgs[0].autoCloseOnEnd !== false : true);
    setIpModalOpen(true);
  };

  const applyQuickWordFormat = (
    mode: 'b' | 'i' | 'u' | 'h3' | 'bullet' | 'numbered',
  ) => {
    const start = Math.max(0, Math.min(ipBodyInput.length, ipBodySelection.start));
    const end = Math.max(start, Math.min(ipBodyInput.length, ipBodySelection.end));
    const hasSel = end > start;
    if (mode === 'bullet' || mode === 'numbered') {
      const prefix = mode === 'bullet' ? '• ' : '1. ';
      const before = ipBodyInput.slice(0, start);
      const needsNl = before.length > 0 && !before.endsWith('\n');
      const insertion = `${needsNl ? '\n' : ''}${prefix}`;
      setIpBodyInput(
        before + insertion + ipBodyInput.slice(start),
      );
      return;
    }
    const inner = hasSel ? ipBodyInput.slice(start, end) : 'text';
    const wrapped = `<${mode}>${inner}</${mode}>`;
    setIpBodyInput(
      ipBodyInput.slice(0, start) + wrapped + ipBodyInput.slice(end),
    );
  };

  const ensureInfoPointDraftSaved = (): string | null => {
    if (editingIpId) {
      return editingIpId;
    }
    if (!ipTitleInput.trim()) {
      Alert.alert(
        'Enter Title First',
        'Please enter Topic Title before uploading or linking images.',
      );
      return null;
    }
    const plain = stripRichMarkupToPlainText(ipBodyInput.trim());
    const html = convertQuickMarkupToBodyHtml(ipBodyInput.trim());
    const nextBody = plain || ipBodyInput.trim();
    const targetSec = sections.find(s => s._id === ipTargetSectionId);
    const isAccordionSec = targetSec?.layoutType === 'accordion';
    const syncedTts = isAccordionSec
      ? ''
      : !ipTtsInput.trim() ||
          (ipOrigBodySnapshot.length > 0 &&
            ipTtsInput.trim() === ipOrigBodySnapshot)
        ? nextBody
        : ipTtsInput.trim();
    const saved = upsertInfoPoint({
      sectionId: ipTargetSectionId,
      title: ipTitleInput.trim(),
      body: nextBody,
      bodyHtml: html,
      ttsText: syncedTts,
      displayOrder: parseInt(ipOrderInput, 10) || 1,
    });
    setEditingIpId(saved._id);
    refreshData();
    return saved._id;
  };

  const linkImageAtPhrase = (img: ImageItem) => {
    const typed = markerPhraseInput.trim();
    const existing = getImageLinkedPhrases(img);
    const nextPhrases = typed
      ? normalizeLinkedPhrases([...existing, typed])
      : existing;
    upsertImage({
      _id: img._id,
      infoPointId: img.infoPointId,
      localPath: img.localPath,
      caption: img.caption,
      displayOrder: img.displayOrder,
      linkedSentenceIndex: null,
      linkedEndSentenceIndex: null,
      linkedPhrase: nextPhrases[0] || null,
      linkedPhrases: nextPhrases,
      linkedPhraseEndMode: markerAutoClose ? 'sentence' : 'manual',
      autoCloseOnEnd: markerAutoClose,
      highlightX: img.highlightX,
      highlightY: img.highlightY,
      highlightW: img.highlightW,
      highlightH: img.highlightH,
      highlightLabel: img.highlightLabel,
      highlightMarks: img.highlightMarks,
    });
    bumpContentRevision();
    setIpImages(getImages(img.infoPointId));
  };

  const unlinkPhraseFromImage = (img: ImageItem) => {
    upsertImage({
      _id: img._id,
      infoPointId: img.infoPointId,
      localPath: img.localPath,
      caption: img.caption,
      displayOrder: img.displayOrder,
      linkedSentenceIndex: null,
      linkedEndSentenceIndex: null,
      linkedPhrase: null,
      linkedPhrases: [],
      linkedPhraseEndMode: img.linkedPhraseEndMode,
      autoCloseOnEnd: img.autoCloseOnEnd,
      highlightX: img.highlightX,
      highlightY: img.highlightY,
      highlightW: img.highlightW,
      highlightH: img.highlightH,
      highlightLabel: img.highlightLabel,
      highlightMarks: img.highlightMarks,
    });
    setMarkerPhraseInput('');
    bumpContentRevision();
    setIpImages(getImages(img.infoPointId));
  };

  const removePhraseImage = (img: ImageItem) => {
    Alert.alert(
      'Remove Highlight Image',
      `Remove "${img.caption || 'this exhibit image'}" from this topic?`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            deleteImage(img._id);
            bumpContentRevision();
            setIpImages(getImages(img.infoPointId));
          },
        },
      ],
    );
  };

  const uploadAndLinkPhraseImage = async () => {
    if (uploadingPhraseImage) {
      return;
    }
    const ipId = ensureInfoPointDraftSaved();
    if (!ipId) {
      return;
    }
    setUploadingPhraseImage(true);
    try {
      const picked = await pickAndCopyMediaAsset('exhibit');
      if (!picked) {
        return;
      }
      upsertImage({
        infoPointId: ipId,
        localPath: picked.destPath,
        caption: picked.fileName || 'Museum Exhibit Image',
        linkedSentenceIndex: null,
        linkedEndSentenceIndex: null,
        linkedPhrase: markerPhraseInput.trim() || undefined,
        linkedPhrases: markerPhraseInput.trim() ? [markerPhraseInput.trim()] : [],
        linkedPhraseEndMode: markerAutoClose ? 'sentence' : 'manual',
        autoCloseOnEnd: markerAutoClose,
      });
      bumpContentRevision();
      setIpImages(getImages(ipId));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not import selected image.';
      Alert.alert('Image Import Failed', msg);
    } finally {
      setUploadingPhraseImage(false);
    }
  };

  const openExistingImgPicker = (
    mode: 'sectionModal' | 'directSection' | 'infoPoint',
    directSectionId?: string,
  ) => {
    if (mode === 'infoPoint') {
      const ipId = ensureInfoPointDraftSaved();
      if (!ipId) {
        return;
      }
    }
    setExistingImgLibrary(getAllLibraryImages());
    setExistingImgQuery('');
    setExistingImgMode(mode);
    setExistingImgTargetSectionId(directSectionId ?? null);
    setExistingImgModalOpen(true);
  };

  const handleSelectLibraryImage = (entry: LibraryImageEntry) => {
    if (existingImgMode === 'sectionModal') {
      setSectionModalImagePath(entry.localPath);
      setSectionModalRemoveImg(false);
      setExistingImgModalOpen(false);
      return;
    }
    if (existingImgMode === 'directSection' && existingImgTargetSectionId) {
      upsertSectionImage(existingImgTargetSectionId, entry.localPath);
      bumpContentRevision();
      refreshData();
      setExistingImgModalOpen(false);
      return;
    }
    if (existingImgMode === 'infoPoint') {
      const ipId = ensureInfoPointDraftSaved();
      if (!ipId) {
        return;
      }
      upsertImage({
        infoPointId: ipId,
        localPath: entry.localPath,
        caption: entry.caption || 'Museum Exhibit Image',
        linkedSentenceIndex: null,
        linkedEndSentenceIndex: null,
        linkedPhrase: markerPhraseInput.trim() || undefined,
        linkedPhrases: markerPhraseInput.trim() ? [markerPhraseInput.trim()] : [],
        linkedPhraseEndMode: markerAutoClose ? 'sentence' : 'manual',
        autoCloseOnEnd: markerAutoClose,
        // Keep reused images isolated per highlighted phrase with zero copied marks.
        highlightMarks: [],
      });
      bumpContentRevision();
      setIpImages(getImages(ipId));
      setExistingImgModalOpen(false);
    }
  };

  const renderExistingImagesOverlay = () => {
    const q = existingImgQuery.trim().toLowerCase();
    const filtered = existingImgLibrary.filter(item => {
      if (!q) {
        return true;
      }
      return (
        (item.caption || '').toLowerCase().includes(q) ||
        item.localPath.toLowerCase().includes(q)
      );
    });
    return (
      <View style={styles.existingOverlayBackdrop}>
        <View style={styles.existingModalCard}>
          <View style={styles.existingHeaderRow}>
            <Text style={styles.modalTitle}>
              {existingImgMode === 'infoPoint' && markerPhraseInput.trim()
                ? `Select Image for "${markerPhraseInput.trim().slice(0, 28)}"`
                : 'Select Existing Image'}
            </Text>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setExistingImgModalOpen(false)}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            value={existingImgQuery}
            onChangeText={setExistingImgQuery}
            style={styles.input}
            placeholder="Search uploaded images..."
            placeholderTextColor={colors.textMuted}
          />
          <ScrollView contentContainerStyle={styles.existingGrid}>
            {filtered.length === 0 ? (
              <Text style={styles.mutedHint}>
                No uploaded images found yet. Upload an image first.
              </Text>
            ) : (
              filtered.map(item => (
                <TouchableOpacity
                  key={item._id}
                  style={styles.existingGridCard}
                  onPress={() => handleSelectLibraryImage(item)}>
                  <Image
                    source={{uri: normalizeImageUri(item.localPath)}}
                    style={styles.existingGridThumb}
                    resizeMode="cover"
                  />
                  <Text style={styles.existingGridCaption} numberOfLines={1}>
                    {item.caption || 'Exhibit Image'}
                  </Text>
                  <Text style={styles.existingGridMeta}>
                    {item._id.startsWith('section_')
                      ? 'Section Cover'
                      : 'Exhibit Photo'}
                    {typeof item.highlightX === 'number' ? ' · Marked' : ''}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    );
  };

  const saveInfoPoint = () => {
    if (!ipTitleInput.trim() || !ipBodyInput.trim()) {
      return;
    }
    const plain = stripRichMarkupToPlainText(ipBodyInput.trim());
    const html = convertQuickMarkupToBodyHtml(ipBodyInput.trim());
    const nextBody = plain || ipBodyInput.trim();
    const targetSec = sections.find(s => s._id === ipTargetSectionId);
    const isAccordionSec = targetSec?.layoutType === 'accordion';
    const syncedTts = isAccordionSec
      ? ''
      : !ipTtsInput.trim() ||
          (ipOrigBodySnapshot.length > 0 &&
            ipTtsInput.trim() === ipOrigBodySnapshot)
        ? nextBody
        : ipTtsInput.trim();
    upsertInfoPoint({
      _id: editingIpId,
      sectionId: ipTargetSectionId,
      title: ipTitleInput.trim(),
      body: nextBody,
      bodyHtml: html,
      ttsText: syncedTts,
      displayOrder: parseInt(ipOrderInput, 10) || 1,
    });
    bumpContentRevision();
    setIpModalOpen(false);
    refreshData();
  };

  const confirmDeleteInfoPoint = (ip: InfoPoint) => {
    Alert.alert('Delete Info Point', `Delete "${ip.title}"?`, [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteInfoPoint(ip._id);
          refreshData();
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
          contentContainerStyle={styles.locTabs}>
          {allLocations.map(loc => {
            const active = loc._id === locationId;
            return (
              <TouchableOpacity
                key={loc._id}
                onPress={() => setLocationId(loc._id)}
                style={[styles.locPill, active && styles.locPillActive]}>
                <Text
                  style={[
                    styles.locPillText,
                    active && styles.locPillTextActive,
                  ]}>
                  {loc.title}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <TouchableOpacity style={styles.addBtn} onPress={openAddSection}>
          <Text style={styles.addBtnText}>+ Add Section</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.heading}>Sections for {locationTitle}</Text>

      <FlatList
        data={sections}
        keyExtractor={item => item._id}
        contentContainerStyle={styles.listContent}
        renderItem={({item}) => {
          const isExpanded = expandedSectionId === item._id;
          const points = pointsBySection[item._id] ?? [];
          return (
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <TouchableOpacity
                  style={styles.sectionTitleBtn}
                  onPress={() =>
                    setExpandedSectionId(isExpanded ? null : item._id)
                  }>
                  <Text style={styles.expandIcon}>
                    {isExpanded ? '▼' : '▶'}
                  </Text>
                  <Text style={styles.sectionTitle}>
                    {item.displayOrder}. {item.title} ({points.length})
                  </Text>
                </TouchableOpacity>
                <View style={styles.rowActions}>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    onPress={() => openEditSection(item)}>
                    <Text style={styles.smallBtnText}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.deleteBtn]}
                    onPress={() => confirmDeleteSection(item)}>
                    <Text style={styles.deleteBtnText}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.sectionMediaRow}>
                {sectionImages[item._id] ? (
                  <Image
                    source={{
                      uri: normalizeImageUri(sectionImages[item._id]),
                    }}
                    style={styles.sectionThumb}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.sectionThumbEmpty}>
                    <Text style={styles.sectionThumbEmptyText}>NO IMAGE</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={styles.smallBtn}
                  disabled={uploadingSectionId === item._id}
                  onPress={() => pickSectionImage(item)}>
                  <View style={styles.btnLoaderRow}>
                    {uploadingSectionId === item._id ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : null}
                    <Text style={styles.smallBtnText}>
                      {uploadingSectionId === item._id
                        ? 'Uploading…'
                        : sectionImages[item._id]
                          ? 'Change Image'
                          : 'Set Image'}
                    </Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.smallBtn, styles.existingPickBtn]}
                  onPress={() => openExistingImgPicker('directSection', item._id)}>
                  <Text style={styles.existingPickBtnText}>Existing Images</Text>
                </TouchableOpacity>
                {sectionImages[item._id] ? (
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.deleteBtn]}
                    onPress={() => confirmRemoveSectionImage(item)}>
                    <Text style={styles.deleteBtnText}>Remove Image</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.sectionModeTabsRow}>
                <TouchableOpacity
                  style={[
                    styles.sectionModeTabBtn,
                    item.layoutType !== 'accordion' &&
                      styles.sectionModeTabActive,
                  ]}
                  onPress={() => switchSectionLayoutMode(item, 'standard')}>
                  <Text
                    style={[
                      styles.sectionModeTabText,
                      item.layoutType !== 'accordion' &&
                        styles.sectionModeTabTextActive,
                    ]}>
                    📄 Tab 1: Normal (Split + Reader)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.sectionModeTabBtn,
                    item.layoutType === 'accordion' &&
                      styles.sectionModeTabActiveAcc,
                  ]}
                  onPress={() => switchSectionLayoutMode(item, 'accordion')}>
                  <Text
                    style={[
                      styles.sectionModeTabText,
                      item.layoutType === 'accordion' &&
                        styles.sectionModeTabTextActive,
                    ]}>
                    🗂 Tab 2: Accordion UI (Col-12)
                  </Text>
                </TouchableOpacity>
              </View>

              {isExpanded ? (
                <View style={styles.pointsContainer}>
                  {points.map(ip => (
                    <View key={ip._id} style={styles.ipRow}>
                      <View style={styles.ipInfo}>
                        <Text style={styles.ipTitle}>{ip.title}</Text>
                        <Text style={styles.ipBody} numberOfLines={2}>
                          {ip.body}
                        </Text>
                      </View>
                      <View style={styles.rowActions}>
                        {item.layoutType !== 'accordion' ? (
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() =>
                              ttsService.speak(ip.ttsText, language)
                            }>
                            <Text style={styles.smallBtnText}>▶ TTS</Text>
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() =>
                            navigation.navigate('AdminImages', {
                              infoPointId: ip._id,
                            })
                          }>
                          <Text style={styles.smallBtnText}>Images</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() => openEditInfoPoint(ip)}>
                          <Text style={styles.smallBtnText}>Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallBtn, styles.deleteBtn]}
                          onPress={() => confirmDeleteInfoPoint(ip)}>
                          <Text style={styles.deleteBtnText}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}

                  <TouchableOpacity
                    style={styles.addIpBtn}
                    onPress={() => openAddInfoPoint(item._id)}>
                    <Text style={styles.addIpBtnText}>
                      {item.layoutType === 'accordion'
                        ? '+ Add Accordion Item'
                        : '+ Add Info Point'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          );
        }}
      />

      {/* Section Modal */}
      <Modal
        visible={sectionModalOpen}
        transparent={true}
        animationType="fade"
        supportedOrientations={['landscape']}
        onRequestClose={() => setSectionModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingSectionId ? 'Edit Section' : 'Add Section'}
            </Text>
            <Text style={styles.fieldLabel}>Section Title</Text>
            <TextInput
              value={sectionTitleInput}
              onChangeText={setSectionTitleInput}
              style={styles.input}
              placeholder="e.g. Flight Controls"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={styles.fieldLabel}>Section Description (optional)</Text>
            <TextInput
              value={sectionDescInput}
              onChangeText={setSectionDescInput}
              style={styles.input}
              placeholder="Short summary shown at top of section page"
              placeholderTextColor={colors.textMuted}
              multiline
            />
            <Text style={styles.fieldLabel}>Display Order</Text>
            <TextInput
              value={sectionOrderInput}
              onChangeText={setSectionOrderInput}
              keyboardType="numeric"
              style={styles.input}
            />
            <Text style={styles.fieldLabel}>Section Design Format</Text>
            <View style={styles.sectionModeTabsRow}>
              <TouchableOpacity
                style={[
                  styles.sectionModeTabBtn,
                  sectionLayoutInput === 'standard' &&
                    styles.sectionModeTabActive,
                ]}
                onPress={() => setSectionLayoutInput('standard')}>
                <Text
                  style={[
                    styles.sectionModeTabText,
                    sectionLayoutInput === 'standard' &&
                      styles.sectionModeTabTextActive,
                  ]}>
                  📄 Normal (Split + Reader)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.sectionModeTabBtn,
                  sectionLayoutInput === 'accordion' &&
                    styles.sectionModeTabActiveAcc,
                ]}
                onPress={() => setSectionLayoutInput('accordion')}>
                <Text
                  style={[
                    styles.sectionModeTabText,
                    sectionLayoutInput === 'accordion' &&
                      styles.sectionModeTabTextActive,
                  ]}>
                  🗂 Accordion UI (Col-12)
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.fieldLabel}>Section Card Image</Text>
            <View style={styles.sectionMediaRow}>
              {sectionModalImagePath ? (
                <Image
                  source={{uri: normalizeImageUri(sectionModalImagePath)}}
                  style={styles.sectionThumb}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.sectionThumbEmpty}>
                  <Text style={styles.sectionThumbEmptyText}>NO IMAGE</Text>
                </View>
              )}
              <TouchableOpacity
                style={styles.smallBtn}
                disabled={uploadingSectionModal}
                onPress={pickImageForSectionModal}>
                <View style={styles.btnLoaderRow}>
                  {uploadingSectionModal ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : null}
                  <Text style={styles.smallBtnText}>
                    {uploadingSectionModal
                      ? 'Uploading…'
                      : sectionModalImagePath
                        ? 'Change Image'
                        : 'Upload Image'}
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallBtn, styles.existingPickBtn]}
                onPress={() => openExistingImgPicker('sectionModal')}>
                <Text style={styles.existingPickBtnText}>Existing Images</Text>
              </TouchableOpacity>
              {sectionModalImagePath ? (
                <TouchableOpacity
                  style={[styles.smallBtn, styles.deleteBtn]}
                  onPress={() => {
                    setSectionModalImagePath(null);
                    setSectionModalRemoveImg(true);
                  }}>
                  <Text style={styles.deleteBtnText}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setSectionModalOpen(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={saveSection}>
                <Text style={styles.saveBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
          {existingImgModalOpen && existingImgMode === 'sectionModal'
            ? renderExistingImagesOverlay()
            : null}
        </View>
      </Modal>

      {/* Info Point Modal */}
      <Modal
        visible={ipModalOpen}
        transparent={true}
        animationType="fade"
        supportedOrientations={['landscape']}
        onRequestClose={() => setIpModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalScrollCenter}>
            <View style={styles.modalCardWide}>
              {(() => {
                const targetSec = sections.find(
                  s => s._id === ipTargetSectionId,
                );
                const isAccModal = targetSec?.layoutType === 'accordion';
                return (
                  <>
                    <Text style={styles.modalTitle}>
                      {isAccModal
                        ? editingIpId
                          ? 'Edit Accordion Item'
                          : 'Add Accordion Item'
                        : editingIpId
                          ? 'Edit Info Point'
                          : 'Add Info Point'}
                    </Text>

                    <Text style={styles.fieldLabel}>
                      {isAccModal ? 'Accordion Header Title' : 'Title'}
                    </Text>
                    <TextInput
                      value={ipTitleInput}
                      onChangeText={setIpTitleInput}
                      style={styles.input}
                      placeholder={
                        isAccModal ? 'Accordion item heading' : 'Topic title'
                      }
                      placeholderTextColor={colors.textMuted}
                    />

                    <Text style={styles.fieldLabel}>
                      {isAccModal
                        ? 'Expanded Content (Bold/Italic/Underline/Bullets)'
                        : 'Body Text (Format Bold/Italic/Bullets & Highlight any words for Trigger)'}
                    </Text>
                    <View style={styles.ttsPreviewRow}>
                      {[
                        {label: 'B Bold', mode: 'b' as const},
                        {label: 'I Italic', mode: 'i' as const},
                        {label: 'U Underline', mode: 'u' as const},
                        {label: 'H3 Subheading', mode: 'h3' as const},
                        {label: '• Bullet', mode: 'bullet' as const},
                        {label: '1. Number', mode: 'numbered' as const},
                      ].map(fmt => (
                        <TouchableOpacity
                          key={fmt.mode}
                          style={styles.smallBtn}
                          onPress={() => applyQuickWordFormat(fmt.mode)}>
                          <Text style={styles.smallBtnText}>{fmt.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      value={ipBodyInput}
                      onChangeText={setIpBodyInput}
                      onSelectionChange={e => {
                        const {start, end} = e.nativeEvent.selection;
                        setIpBodySelection({start, end});
                        if (!isAccModal && end > start) {
                          const picked = ipBodyInput
                            .slice(start, end)
                            .replace(/<\/?(?:b|i|u|h3)>/gi, '')
                            .replace(/\s+/g, ' ')
                            .trim();
                          if (picked.length >= 2) {
                            setMarkerPhraseInput(picked);
                          }
                        }
                      }}
                      style={[styles.input, styles.textArea]}
                      multiline={true}
                      placeholder="Detailed museum exhibit information..."
                      placeholderTextColor={colors.textMuted}
                    />

                    {!isAccModal ? (
                      <>
                        <Text style={styles.fieldLabel}>
                          TTS Narration Script (insert [pause:2s] where reader should pause)
                        </Text>
                        <TextInput
                          value={ipTtsInput}
                          onChangeText={setIpTtsInput}
                          onSelectionChange={e => {
                            const {start, end} = e.nativeEvent.selection;
                            if (end > start) {
                              const picked = ipTtsInput
                                .slice(start, end)
                                .replace(/\s+/g, ' ')
                                .trim();
                              if (picked.length >= 2) {
                                setMarkerPhraseInput(picked);
                              }
                            }
                          }}
                          style={[styles.input, styles.textArea]}
                          multiline={true}
                          placeholder="e.g. Look at the HUD. [pause:2s] Now observe the throttle quadrant."
                          placeholderTextColor={colors.textMuted}
                        />

                        <View style={styles.ttsPreviewRow}>
                          {['0.25', '0.50', '0.75', '1', '2', '3'].map(sec => (
                            <TouchableOpacity
                              key={sec}
                              style={styles.smallBtn}
                              onPress={() =>
                                setIpTtsInput(prev => {
                                  const base = prev.trimEnd();
                                  return base
                                    ? `${base} [pause:${sec}s] `
                                    : `[pause:${sec}s] `;
                                })
                              }>
                              <Text style={styles.smallBtnText}>+ Pause {sec}s</Text>
                            </TouchableOpacity>
                          ))}
                          <TextInput
                            value={customPauseInput}
                            onChangeText={setCustomPauseInput}
                            keyboardType="decimal-pad"
                            placeholder="sec (0.25..)"
                            placeholderTextColor={colors.textMuted}
                            style={[styles.input, {width: 84, paddingVertical: 5}]}
                          />
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={() => {
                              const val = parseFloat(customPauseInput.trim());
                              if (Number.isNaN(val) || val < 0.05 || val > 30) {
                                Alert.alert(
                                  'Invalid Pause',
                                  'Enter seconds between 0.05 and 30.',
                                );
                                return;
                              }
                              const fmt = Number.isInteger(val)
                                ? String(val)
                                : val.toFixed(2).replace(/0$/, '');
                              setIpTtsInput(prev => {
                                const base = prev.trimEnd();
                                return base
                                  ? `${base} [pause:${fmt}s] `
                                  : `[pause:${fmt}s] `;
                              });
                              setCustomPauseInput('');
                            }}>
                            <Text style={styles.smallBtnText}>+ Custom Pause</Text>
                          </TouchableOpacity>
                        </View>

                        <View style={styles.ttsPreviewRow}>
                          <TouchableOpacity
                            style={styles.previewTtsBtn}
                            onPress={() =>
                              ttsService.speak(ipTtsInput || ipBodyInput, language)
                            }>
                            <Text style={styles.previewTtsText}>▶ Preview TTS</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.stopTtsBtn}
                            onPress={() => ttsService.stop()}>
                            <Text style={styles.smallBtnText}>⏹ Stop TTS</Text>
                          </TouchableOpacity>
                        </View>
                      </>
                    ) : null}
                  </>
                );
              })()}

              <View style={styles.markerSection}>
                <Text style={styles.fieldLabel}>
                  Link / Remove Highlighted Text &amp; Images
                </Text>
                <View style={styles.markerPickerCard}>
                  <View style={styles.markerRuleRow}>
                    <TextInput
                      value={markerPhraseInput}
                      onChangeText={setMarkerPhraseInput}
                      style={[
                        styles.input,
                        {flex: 1, marginBottom: 8, paddingVertical: 8},
                      ]}
                      placeholder="Select words above OR type phrase (e.g. the low-pressure fuel system)"
                      placeholderTextColor={colors.textMuted}
                    />
                    {markerPhraseInput.trim().length > 0 ? (
                      <TouchableOpacity
                        style={[styles.smallBtn, styles.deleteBtn, {marginBottom: 8}]}
                        onPress={() => setMarkerPhraseInput('')}>
                        <Text style={styles.deleteBtnText}>✕ Clear Text</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <View style={styles.markerRuleRow}>
                    <TouchableOpacity
                      style={[
                        styles.smallBtn,
                        !markerAutoClose && {
                          borderColor: colors.highlight,
                          backgroundColor: 'rgba(217,119,6,0.16)',
                        },
                      ]}
                      onPress={() => setMarkerAutoClose(prev => !prev)}>
                      <Text style={styles.smallBtnText}>
                        {markerAutoClose ? 'Auto-close: ON' : 'Manual close'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.saveBtn}
                      disabled={uploadingPhraseImage}
                      onPress={uploadAndLinkPhraseImage}>
                      <View style={styles.btnLoaderRow}>
                        {uploadingPhraseImage ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : null}
                        <Text style={styles.saveBtnText}>
                          {uploadingPhraseImage ? 'Uploading…' : '+ Upload Image'}
                        </Text>
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallBtn, styles.existingPickBtn]}
                      onPress={() => openExistingImgPicker('infoPoint')}>
                      <Text style={styles.existingPickBtnText}>
                        Existing Images
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {ipImages.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{gap: 8, paddingTop: 8}}>
                      {ipImages.map(img => (
                        <View
                          key={img._id}
                          style={[
                            styles.miniPickThumb,
                            Boolean(img.linkedPhrase) &&
                              styles.miniPickThumbActive,
                          ]}>
                          <TouchableOpacity
                            onPress={() => linkImageAtPhrase(img)}>
                            <Image
                              source={{
                                uri: normalizeImageUri(img.localPath),
                              }}
                              style={{
                                width: 96,
                                height: 56,
                                borderRadius: 4,
                              }}
                              resizeMode="cover"
                            />
                            <Text
                              style={{fontSize: 10, color: colors.text, marginTop: 2}}
                              numberOfLines={1}>
                              {img.caption || 'Photo'}
                            </Text>
                            <Text
                              style={{
                                fontSize: 9,
                                color:
                                  getImageLinkedPhrases(img).length > 0
                                    ? colors.highlight
                                    : colors.textMuted,
                              }}
                              numberOfLines={1}>
                              {(() => {
                                const phrases = getImageLinkedPhrases(img);
                                if (phrases.length > 1) {
                                  return `${phrases.length} texts: "${phrases[0]}"`;
                                }
                                return phrases[0]
                                  ? `"${phrases[0]}"`
                                  : 'Tap to add phrase';
                              })()}
                            </Text>
                          </TouchableOpacity>
                          <View style={[styles.markerRuleRow, {marginTop: 4}]}>
                            {getImageLinkedPhrases(img).length > 0 ? (
                              <TouchableOpacity
                                style={styles.smallBtn}
                                onPress={() => unlinkPhraseFromImage(img)}>
                                <Text style={[styles.smallBtnText, {fontSize: 9}]}>
                                  ✕ Remove Text
                                </Text>
                              </TouchableOpacity>
                            ) : null}
                            <TouchableOpacity
                              style={[styles.smallBtn, styles.deleteBtn]}
                              onPress={() => removePhraseImage(img)}>
                              <Text style={[styles.deleteBtnText, {fontSize: 9}]}>
                                🗑 Remove
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))}
                    </ScrollView>
                  ) : (
                    <Text style={styles.mutedHint}>
                      No images linked yet — highlight text above and tap "+ Upload Image" or "Existing Images".
                    </Text>
                  )}
                </View>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => {
                    ttsService.stop();
                    setIpModalOpen(false);
                  }}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={saveInfoPoint}>
                  <Text style={styles.saveBtnText}>Save Info Point</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
          {existingImgModalOpen && existingImgMode === 'infoPoint'
            ? renderExistingImagesOverlay()
            : null}
        </View>
      </Modal>

      <Modal
        visible={existingImgModalOpen && existingImgMode === 'directSection'}
        transparent={true}
        animationType="fade"
        supportedOrientations={['landscape']}
        onRequestClose={() => setExistingImgModalOpen(false)}>
        {renderExistingImagesOverlay()}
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
    marginBottom: spacing.sm,
  },
  locTabs: {
    gap: spacing.sm,
    paddingRight: spacing.md,
  },
  locPill: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  locPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentGlow,
  },
  locPillText: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  locPillTextActive: {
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
  heading: {
    color: colors.text,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
    marginBottom: spacing.sm,
  },
  listContent: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sectionMediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  sectionThumb: {
    width: 96,
    height: 56,
    borderRadius: 8,
    backgroundColor: colors.headerBg,
  },
  sectionThumbEmpty: {
    width: 96,
    height: 56,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionThumbEmptyText: {
    color: colors.textMuted,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
  },
  expandIcon: {
    color: colors.accent,
    fontSize: 16,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: typography.headingSM,
    fontWeight: typography.fontWeightBold,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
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
  pointsContainer: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  ipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: spacing.md,
    gap: spacing.md,
  },
  ipInfo: {
    flex: 1,
    gap: 4,
  },
  ipTitle: {
    color: colors.text,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  ipBody: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
  },
  addIpBtn: {
    alignSelf: 'flex-start',
    borderColor: colors.accent,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    marginTop: spacing.xs,
  },
  addIpBtnText: {
    color: colors.accentGlow,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 16, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalScrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    width: 480,
    maxWidth: '92%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  modalCardWide: {
    width: 640,
    maxWidth: '94%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  modalTitle: {
    color: colors.accent,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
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
  textArea: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  ttsPreviewRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  previewTtsBtn: {
    backgroundColor: colors.accent,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  previewTtsText: {
    color: '#FFFFFF',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  stopTtsBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
    marginTop: spacing.sm,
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
  btnLoaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  markerSection: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 6,
  },
  markerRow: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    gap: 4,
  },
  markerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  markerSentenceTxt: {
    flex: 1,
    color: colors.text,
    fontSize: typography.caption,
  },
  markerLinkedMeta: {
    color: colors.highlight,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
  },
  markerPickerCard: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  markerRuleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  miniPickThumb: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 4,
    width: 88,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  miniPickThumbActive: {
    borderColor: colors.highlight,
  },
  mutedHint: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 6,
  },
  existingPickBtn: {
    borderColor: colors.highlight,
    backgroundColor: 'rgba(217,119,6,0.14)',
  },
  existingPickBtnText: {
    color: colors.highlight,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
  },
  existingOverlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(11, 31, 58, 0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    zIndex: 999,
  },
  existingModalCard: {
    width: '86%',
    maxWidth: 740,
    maxHeight: '86%',
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  existingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  existingGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 6,
  },
  existingGridCard: {
    width: 146,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 10,
    padding: 6,
    gap: 4,
  },
  existingGridThumb: {
    width: '100%',
    height: 86,
    borderRadius: 6,
    backgroundColor: colors.surface,
  },
  existingGridCaption: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
  },
  existingGridMeta: {
    color: colors.accent,
    fontSize: 10,
  },
  sectionModeTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
    marginBottom: 4,
  },
  sectionModeTabBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  sectionModeTabActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  sectionModeTabActiveAcc: {
    backgroundColor: '#0B1F3A',
    borderColor: colors.highlight,
  },
  sectionModeTabText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
  },
  sectionModeTabTextActive: {
    color: '#FFFFFF',
  },
});

export default AdminSectionScreen;

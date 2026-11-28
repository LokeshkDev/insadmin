import React, {useCallback, useState} from 'react';
import {
  Alert,
  FlatList,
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
import {AdminStackParamList} from '../navigation/AdminNavigator';
import AircraftOutline from '../components/AircraftOutline/AircraftOutline';
import {
  deleteGuidanceStep,
  getGuidanceSteps,
  getLocations,
  reorderGuidanceSteps,
  upsertGuidanceStep,
} from '../services/db/realmQueries';
import {ttsService} from '../services/tts/ttsService';
import {GuidanceStep, Location} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {colors, getLocationColor} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'AdminGuidance'>;

const HIGHLIGHT_TARGETS = [
  {id: 'nose', label: 'Nose & Radar'},
  {id: 'cockpit', label: 'Flight Cockpit'},
  {id: 'wingPort', label: 'Port Wing'},
  {id: 'wingStbd', label: 'Starboard Wing'},
  {id: 'fuselage', label: 'Centre Fuselage'},
  {id: 'tail', label: 'Tail Assembly'},
];

const AdminGuidanceScreen: React.FC<Props> = ({route}) => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const language = useSettingsStore(state => state.language);

  const [locationId, setLocationId] = useState(
    route.params?.locationId || assignedLocation || 'cockpit',
  );
  const [locations, setLocations] = useState<Location[]>([]);
  const [steps, setSteps] = useState<GuidanceStep[]>([]);
  const [previewTarget, setPreviewTarget] = useState(locationId);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [narrationInput, setNarrationInput] = useState('');
  const [targetInput, setTargetInput] = useState(locationId);

  const refreshSteps = useCallback(() => {
    setLocations(getLocations());
    const loaded = getGuidanceSteps(locationId);
    setSteps(loaded);
    if (loaded.length > 0) {
      setPreviewTarget(loaded[0].highlightTarget);
    } else {
      setPreviewTarget(locationId);
    }
  }, [locationId]);

  useFocusEffect(
    useCallback(() => {
      refreshSteps();
      return () => {
        ttsService.stop();
      };
    }, [refreshSteps]),
  );

  const handleMove = (index: number, delta: -1 | 1) => {
    const newIndex = index + delta;
    if (newIndex < 0 || newIndex >= steps.length) {
      return;
    }
    const reordered = [...steps];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(newIndex, 0, moved);
    reorderGuidanceSteps(
      locationId,
      reordered.map(s => s._id),
    );
    refreshSteps();
  };

  const handlePreviewStep = (step: GuidanceStep) => {
    setPreviewTarget(step.highlightTarget);
    ttsService.speak(step.narrationText, language);
  };

  const openAddStep = () => {
    setEditingId(undefined);
    setNarrationInput('');
    setTargetInput(locationId);
    setModalVisible(true);
  };

  const openEditStep = (step: GuidanceStep) => {
    setEditingId(step._id);
    setNarrationInput(step.narrationText);
    setTargetInput(step.highlightTarget);
    setModalVisible(true);
  };

  const saveStep = () => {
    if (!narrationInput.trim()) {
      return;
    }
    const existing = steps.find(s => s._id === editingId);
    upsertGuidanceStep({
      _id: editingId,
      locationId,
      stepOrder: existing?.stepOrder ?? steps.length + 1,
      narrationText: narrationInput.trim(),
      highlightTarget: targetInput,
    });
    setModalVisible(false);
    refreshSteps();
  };

  const confirmDelete = (step: GuidanceStep) => {
    Alert.alert('Delete Guidance Step', `Delete Step #${step.stepOrder}?`, [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteGuidanceStep(step._id);
          refreshSteps();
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
          {locations.map(loc => {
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
        <TouchableOpacity style={styles.addBtn} onPress={openAddStep}>
          <Text style={styles.addBtnText}>+ Add Step</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.splitRow}>
        <View style={styles.leftColumn}>
          <FlatList
            data={steps}
            keyExtractor={item => item._id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                No guidance steps configured for this location.
              </Text>
            }
            renderItem={({item, index}) => (
              <View style={styles.stepCard}>
                <View style={styles.stepHeader}>
                  <Text style={styles.stepNum}>Step {item.stepOrder}</Text>
                  <View
                    style={[
                      styles.targetChip,
                      {borderColor: getLocationColor(item.highlightTarget)},
                    ]}>
                    <Text style={styles.targetChipText}>
                      Target: {item.highlightTarget}
                    </Text>
                  </View>
                </View>

                <Text style={styles.stepText}>{item.narrationText}</Text>

                <View style={styles.stepActions}>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    disabled={index === 0}
                    onPress={() => handleMove(index, -1)}>
                    <Text style={styles.smallBtnText}>▲</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    disabled={index === steps.length - 1}
                    onPress={() => handleMove(index, 1)}>
                    <Text style={styles.smallBtnText}>▼</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.previewBtn]}
                    onPress={() => handlePreviewStep(item)}>
                    <Text style={styles.previewBtnText}>▶ Preview</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    onPress={() => openEditStep(item)}>
                    <Text style={styles.smallBtnText}>Edit</Text>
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
        </View>

        <View style={styles.rightPreview}>
          <Text style={styles.previewLabel}>
            AIRCRAFT HIGHLIGHT PREVIEW: {previewTarget.toUpperCase()}
          </Text>
          <View style={styles.outlineWrapper}>
            <AircraftOutline
              selectedLocation={previewTarget}
              assignedLocation={locationId}
              onLocationPress={locId => setPreviewTarget(locId)}
            />
          </View>
        </View>
      </View>

      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="fade"
        supportedOrientations={['landscape']}
        onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingId ? 'Edit Guidance Step' : 'Add Guidance Step'}
            </Text>

            <Text style={styles.fieldLabel}>Highlight Target Region</Text>
            <View style={styles.targetsGrid}>
              {HIGHLIGHT_TARGETS.map(target => {
                const selected = targetInput === target.id;
                return (
                  <TouchableOpacity
                    key={target.id}
                    onPress={() => setTargetInput(target.id)}
                    style={[
                      styles.targetOption,
                      selected && {
                        borderColor: getLocationColor(target.id),
                        backgroundColor: 'rgba(30, 144, 255, 0.2)',
                      },
                    ]}>
                    <Text style={styles.targetOptionText}>{target.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>
              Spoken Narration Text (insert [pause:2s] for custom sentence pauses)
            </Text>
            <TextInput
              value={narrationInput}
              onChangeText={setNarrationInput}
              style={[styles.input, styles.textArea]}
              multiline={true}
              placeholder="e.g. On your left, inspect the port engine nacelle. [pause:2s] Look inside the intake."
              placeholderTextColor={colors.textMuted}
            />

            <View style={[styles.stepActions, {marginTop: 4}]}>
              {[1, 2, 3, 5].map(sec => (
                <TouchableOpacity
                  key={sec}
                  style={styles.smallBtn}
                  onPress={() =>
                    setNarrationInput(prev => {
                      const base = prev.trimEnd();
                      return base ? `${base} [pause:${sec}s] ` : `[pause:${sec}s] `;
                    })
                  }>
                  <Text style={styles.smallBtnText}>+ Pause {sec}s</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => {
                  ttsService.stop();
                  setModalVisible(false);
                }}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => ttsService.speak(narrationInput, language)}>
                <Text style={styles.smallBtnText}>▶ Test Audio</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={saveStep}>
                <Text style={styles.saveBtnText}>Save Step</Text>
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
  locTabs: {
    gap: spacing.sm,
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
  splitRow: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.md,
  },
  leftColumn: {
    flex: 1.3,
  },
  listContent: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  stepCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
    gap: spacing.sm,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepNum: {
    color: colors.highlight,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  targetChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.surfaceAlt,
  },
  targetChipText: {
    color: colors.text,
    fontSize: typography.caption,
  },
  stepText: {
    color: colors.text,
    fontSize: typography.bodyMD,
    lineHeight: 22,
  },
  stepActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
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
  previewBtn: {
    backgroundColor: colors.accent,
    borderColor: colors.accentGlow,
  },
  previewBtnText: {
    color: '#FFFFFF',
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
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
  rightPreview: {
    flex: 0.75,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  previewLabel: {
    color: colors.accentGlow,
    fontSize: typography.label,
    fontWeight: typography.fontWeightBold,
    textAlign: 'center',
    paddingVertical: spacing.xs,
    backgroundColor: colors.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  outlineWrapper: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 16, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: 600,
    maxWidth: '92%',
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
  targetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  targetOption: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  targetOptionText: {
    color: colors.text,
    fontSize: typography.caption,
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
    minHeight: 88,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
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
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
});

export default AdminGuidanceScreen;

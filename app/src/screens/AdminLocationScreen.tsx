import React, {useCallback, useState} from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {AdminStackParamList} from '../navigation/AdminNavigator';
import {
  getLocations,
  setDeviceConfig,
  updateLocation,
} from '../services/db/realmQueries';
import {Location} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {colors, getLocationColor} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'AdminLocation'>;

const AdminLocationScreen: React.FC<Props> = ({navigation}) => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const deviceName = useSettingsStore(state => state.deviceName);
  const kioskMode = useSettingsStore(state => state.kioskMode);
  const setAssignedLocation = useSettingsStore(
    state => state.setAssignedLocation,
  );

  const [locations, setLocations] = useState<Location[]>([]);
  const [editing, setEditing] = useState<Location | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [introInput, setIntroInput] = useState('');
  const [orderInput, setOrderInput] = useState('1');

  const handleSetDefault = (locId: string) => {
    setAssignedLocation(locId);
    setDeviceConfig(locId, deviceName, kioskMode);
  };

  const refreshLocations = useCallback(() => {
    setLocations(getLocations());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshLocations();
    }, [refreshLocations]),
  );

  const openEditor = (loc: Location) => {
    setEditing(loc);
    setTitleInput(loc.title);
    setIntroInput(loc.shortIntro || '');
    setOrderInput(String(loc.displayOrder));
  };

  const handleSave = () => {
    if (!editing || !titleInput.trim()) {
      return;
    }
    const parsedOrder = parseInt(orderInput, 10);
    updateLocation(editing._id, {
      title: titleInput.trim(),
      shortIntro: introInput.trim(),
      displayOrder: Number.isNaN(parsedOrder)
        ? editing.displayOrder
        : parsedOrder,
    });
    setEditing(null);
    refreshLocations();
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={locations}
        keyExtractor={item => item._id}
        contentContainerStyle={styles.listContent}
        renderItem={({item}) => {
          const isDefault = item._id === assignedLocation;
          return (
            <View
              style={[
                styles.rowCard,
                isDefault && styles.rowCardDefault,
              ]}>
              <View
                style={[
                  styles.colorStripe,
                  {backgroundColor: getLocationColor(item._id)},
                ]}
              />
              <View style={styles.infoCol}>
                <View style={styles.titleRow}>
                  <Text style={styles.orderBadge}>#{item.displayOrder}</Text>
                  <Text style={styles.locTitle}>{item.title}</Text>
                  <Text style={styles.idTag}>({item._id})</Text>
                  {isDefault ? (
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultBadgeText}>
                        ★ DEFAULT STATION
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.introText} numberOfLines={2}>
                  {item.shortIntro || 'No description'}
                </Text>
              </View>
              <View style={styles.actionsCol}>
                <TouchableOpacity
                  style={[
                    styles.defaultBtn,
                    isDefault && styles.defaultBtnActive,
                  ]}
                  disabled={isDefault}
                  onPress={() => handleSetDefault(item._id)}>
                  <Text
                    style={[
                      styles.defaultBtnText,
                      isDefault && styles.defaultBtnTextActive,
                    ]}>
                    {isDefault ? '★ Default' : 'Set Default'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() =>
                    navigation.navigate('AdminSection', {locationId: item._id})
                  }>
                  <Text style={styles.actionBtnText}>Sections</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() =>
                    navigation.navigate('AdminGuidance', {locationId: item._id})
                  }>
                  <Text style={styles.actionBtnText}>Guidance</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.editBtn}
                  onPress={() => openEditor(item)}>
                  <Text style={styles.editBtnText}>Edit</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />

      <Modal
        visible={Boolean(editing)}
        transparent={true}
        animationType="fade"
        supportedOrientations={['landscape']}
        onRequestClose={() => setEditing(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Edit Location ({editing?._id})
            </Text>

            <Text style={styles.fieldLabel}>Title</Text>
            <TextInput
              value={titleInput}
              onChangeText={setTitleInput}
              style={styles.input}
              placeholder="Location title"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.fieldLabel}>Short Introduction</Text>
            <TextInput
              value={introInput}
              onChangeText={setIntroInput}
              style={[styles.input, styles.textArea]}
              multiline={true}
              placeholder="Location introduction"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.fieldLabel}>Display Order</Text>
            <TextInput
              value={orderInput}
              onChangeText={setOrderInput}
              keyboardType="numeric"
              style={styles.input}
              placeholder="1"
              placeholderTextColor={colors.textMuted}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setEditing(null)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
                <Text style={styles.saveBtnText}>Save Changes</Text>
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
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
    paddingRight: spacing.md,
  },
  rowCardDefault: {
    borderColor: colors.highlight,
    borderWidth: 1.5,
  },
  defaultBadge: {
    backgroundColor: 'rgba(217, 119, 6, 0.14)',
    borderColor: colors.highlight,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  defaultBadgeText: {
    color: colors.highlight,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
  },
  defaultBtn: {
    backgroundColor: 'rgba(217, 119, 6, 0.12)',
    borderColor: colors.highlight,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  defaultBtnActive: {
    backgroundColor: colors.highlight,
  },
  defaultBtnText: {
    color: colors.highlight,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  defaultBtnTextActive: {
    color: '#FFFFFF',
  },
  colorStripe: {
    width: 8,
    height: '100%',
  },
  infoCol: {
    flex: 1,
    padding: spacing.md,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  orderBadge: {
    color: colors.highlight,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  locTitle: {
    color: colors.text,
    fontSize: typography.headingSM,
    fontWeight: typography.fontWeightBold,
  },
  idTag: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  introText: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
  },
  actionsCol: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  actionBtnText: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  editBtn: {
    backgroundColor: colors.accent,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  editBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 16, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: 560,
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
    marginBottom: spacing.xs,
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
    minHeight: 80,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
    marginTop: spacing.md,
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

export default AdminLocationScreen;

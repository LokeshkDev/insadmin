import React, {useCallback, useState} from 'react';
import {
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import Svg, {Circle, Path} from 'react-native-svg';
import EncryptedStorage from 'react-native-encrypted-storage';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {AdminStackParamList} from '../navigation/AdminNavigator';
import {ADMIN_TOKEN_STORAGE_KEY} from '../navigation/RootNavigator';
import {
  deleteLocation,
  getLocations,
  setDeviceConfig,
  updateLocation,
  upsertLocation,
} from '../services/db/realmQueries';
import {Location, useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {colors, getLocationColor} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'AdminLocation'>;

const MAP_BOX_WIDTH = 180;
const MAP_BOX_HEIGHT = 300;

const DEFAULT_REGION_COORDS: Record<string, {x: number; y: number}> = {
  nose: {x: 150, y: 50},
  cockpit: {x: 150, y: 120},
  wingPort: {x: 55, y: 190},
  wingStbd: {x: 245, y: 190},
  fuselage: {x: 150, y: 280},
  tail: {x: 150, y: 430},
};

const AdminLocationScreen: React.FC<Props> = ({navigation}) => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const deviceName = useSettingsStore(state => state.deviceName);
  const kioskMode = useSettingsStore(state => state.kioskMode);
  const serverUrl = useSettingsStore(state => state.serverUrl);
  const setAssignedLocation = useSettingsStore(
    state => state.setAssignedLocation,
  );
  const bumpContentRevision = useContentStore(
    state => state.bumpContentRevision,
  );

  const [locations, setLocations] = useState<Location[]>([]);
  const [editing, setEditing] = useState<Location | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [introInput, setIntroInput] = useState('');
  const [orderInput, setOrderInput] = useState('1');
  const [editMapX, setEditMapX] = useState<number | null>(null);
  const [editMapY, setEditMapY] = useState<number | null>(null);

  // Add New Location modal state
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [newName, setNewName] = useState('');
  const [newIntro, setNewIntro] = useState('');
  const [newOrder, setNewOrder] = useState('');
  const [newMapX, setNewMapX] = useState<number | null>(null);
  const [newMapY, setNewMapY] = useState<number | null>(null);
  const [addSaving, setAddSaving] = useState(false);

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
    const fallback = DEFAULT_REGION_COORDS[loc._id];
    setEditMapX(typeof loc.mapX === 'number' ? loc.mapX : fallback?.x ?? null);
    setEditMapY(typeof loc.mapY === 'number' ? loc.mapY : fallback?.y ?? null);
  };

  const handleSave = async () => {
    if (!editing || !titleInput.trim()) {
      return;
    }
    const parsedOrder = parseInt(orderInput, 10);
    const nextOrder = Number.isNaN(parsedOrder)
      ? editing.displayOrder
      : parsedOrder;

    updateLocation(editing._id, {
      title: titleInput.trim(),
      shortIntro: introInput.trim(),
      displayOrder: nextOrder,
      mapX: editMapX,
      mapY: editMapY,
    });

    try {
      const token = await EncryptedStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
      const cleanUrl = (serverUrl || '').trim().replace(/\/+$/, '');
      if (
        token &&
        !token.startsWith('offline-local-admin') &&
        cleanUrl.length > 0
      ) {
        await fetch(`${cleanUrl}/api/locations/${encodeURIComponent(editing._id)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            title: titleInput.trim(),
            shortIntro: introInput.trim(),
            displayOrder: nextOrder,
            mapX: editMapX,
            mapY: editMapY,
          }),
        });
      }
    } catch {
      // Offline local save already applied
    }

    bumpContentRevision();
    setEditing(null);
    refreshLocations();
  };

  const confirmDeleteLocation = (loc: Location) => {
    if (locations.length <= 1) {
      Alert.alert(
        'Cannot Delete',
        'At least one aircraft location must remain configured.',
      );
      return;
    }
    Alert.alert(
      'Delete Location',
      `Delete "${loc.title}" and all of its sections, info points, and images?`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            deleteLocation(loc._id);
            if (assignedLocation === loc._id) {
              const fallback = locations.find(l => l._id !== loc._id);
              if (fallback) {
                handleSetDefault(fallback._id);
              }
            }
            try {
              const token = await EncryptedStorage.getItem(
                ADMIN_TOKEN_STORAGE_KEY,
              );
              const cleanUrl = (serverUrl || '').trim().replace(/\/+$/, '');
              if (
                token &&
                !token.startsWith('offline-local-admin') &&
                cleanUrl.length > 0
              ) {
                await fetch(
                  `${cleanUrl}/api/locations/${encodeURIComponent(loc._id)}`,
                  {
                    method: 'DELETE',
                    headers: {Authorization: `Bearer ${token}`},
                  },
                );
              }
            } catch {
              // Ignore remote error when offline
            }
            bumpContentRevision();
            setEditing(null);
            refreshLocations();
          },
        },
      ],
    );
  };

  const openAddModal = () => {
    setNewName('');
    setNewIntro('');
    setNewOrder(String(locations.length + 1));
    setNewMapX(null);
    setNewMapY(null);
    setAddModalVisible(true);
  };

  const handleAddLocation = async () => {
    if (!newName.trim()) {
      Alert.alert('Name Required', 'Please enter a name for the new location.');
      return;
    }
    setAddSaving(true);
    try {
      const parsedOrder = parseInt(newOrder, 10);
      const displayOrder = Number.isNaN(parsedOrder)
        ? locations.length + 1
        : parsedOrder;

      const created = upsertLocation({
        title: newName.trim(),
        shortIntro: newIntro.trim(),
        displayOrder,
        mapX: newMapX ?? undefined,
        mapY: newMapY ?? undefined,
      });

      // Also push to backend if authenticated with a real server JWT
      try {
        const token = await EncryptedStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
        const cleanUrl = (serverUrl || '').trim().replace(/\/+$/, '');
        if (
          token &&
          !token.startsWith('offline-local-admin') &&
          cleanUrl.length > 0
        ) {
          await fetch(`${cleanUrl}/api/locations`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              _id: created._id,
              title: created.title,
              shortIntro: created.shortIntro || '',
              displayOrder: created.displayOrder,
              mapX: created.mapX,
              mapY: created.mapY,
            }),
          });
        }
      } catch {
        // Local Realm save already succeeded cleanly for offline usage
      }

      bumpContentRevision();
      setAddModalVisible(false);
      refreshLocations();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save location.';
      Alert.alert('Error', msg);
    } finally {
      setAddSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topHeaderRow}>
        <Text style={styles.topHeaderHint}>
          {locations.length} Stations Configured · Tap "+ Add Location" to pin a new spot on the aircraft
        </Text>
        <TouchableOpacity
          style={styles.addLocationBtn}
          onPress={openAddModal}
          activeOpacity={0.8}>
          <Text style={styles.addLocationBtnText}>+ Add Location</Text>
        </TouchableOpacity>
      </View>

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
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => confirmDeleteLocation(item)}>
                  <Text style={styles.deleteBtnText}>Delete</Text>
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
          <View style={styles.addModalCard}>
            <Text style={styles.modalTitle}>
              Edit Location ({editing?._id})
            </Text>

            <View style={styles.addModalBodyRow}>
              <View style={styles.addFormCol}>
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
              </View>

              <View style={styles.mapPickerCol}>
                <Text style={styles.fieldLabel}>
                  Tap Aircraft to Position Pin
                </Text>
                <TouchableWithoutFeedback
                  onPress={e => {
                    const lx = e.nativeEvent.locationX;
                    const ly = e.nativeEvent.locationY;
                    setEditMapX(
                      Math.round((lx / MAP_BOX_WIDTH) * 300 * 10) / 10,
                    );
                    setEditMapY(
                      Math.round((ly / MAP_BOX_HEIGHT) * 500 * 10) / 10,
                    );
                  }}>
                  <View style={styles.miniJetBox}>
                    <Svg
                      width={MAP_BOX_WIDTH}
                      height={MAP_BOX_HEIGHT}
                      viewBox="0 0 300 500">
                      <Path
                        d="M 150 22 C 164 24, 174 52, 175 96 L 175 348 C 175 372, 168 394, 158 468 C 154 476, 146 476, 142 468 C 132 394, 125 372, 125 348 L 125 96 C 126 52, 136 22, 150 22 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={2}
                      />
                      <Path
                        d="M 125 150 L 14 234 L 14 256 L 44 252 L 125 242 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={2}
                      />
                      <Path
                        d="M 175 150 L 286 234 L 286 256 L 256 252 L 175 242 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={2}
                      />
                      <Path
                        d="M 139 412 L 80 456 L 80 468 L 143 450 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={1.8}
                      />
                      <Path
                        d="M 161 412 L 220 456 L 220 468 L 157 450 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={1.8}
                      />
                      {editMapX !== null && editMapY !== null ? (
                        <>
                          <Circle
                            cx={editMapX}
                            cy={editMapY}
                            r={16}
                            fill="rgba(217, 119, 6, 0.28)"
                            stroke={colors.highlight}
                            strokeWidth={2}
                          />
                          <Circle
                            cx={editMapX}
                            cy={editMapY}
                            r={8}
                            fill={colors.highlight}
                            stroke="#FFFFFF"
                            strokeWidth={2.5}
                          />
                        </>
                      ) : null}
                    </Svg>
                  </View>
                </TouchableWithoutFeedback>
                <View style={styles.pinMetaRow}>
                  <Text style={styles.coordHint}>
                    {editMapX !== null && editMapY !== null
                      ? `(${Math.round(editMapX)}, ${Math.round(editMapY)})`
                      : 'Tap to pin'}
                  </Text>
                  {editing && DEFAULT_REGION_COORDS[editing._id] ? (
                    <TouchableOpacity
                      onPress={() => {
                        const def = DEFAULT_REGION_COORDS[editing._id];
                        setEditMapX(def.x);
                        setEditMapY(def.y);
                      }}>
                      <Text style={styles.resetPinText}>Reset Default</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            </View>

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

      {/* Add New Location + Jet Map Pin Placement Modal */}
      <Modal
        visible={addModalVisible}
        transparent={true}
        animationType="fade"
        supportedOrientations={['landscape']}
        onRequestClose={() => setAddModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.addModalCard}>
            <Text style={styles.modalTitle}>Add New Aircraft Location</Text>

            <View style={styles.addModalBodyRow}>
              <View style={styles.addFormCol}>
                <Text style={styles.fieldLabel}>Location Name *</Text>
                <TextInput
                  value={newName}
                  onChangeText={setNewName}
                  style={styles.input}
                  placeholder="e.g. Underwing Weapons Pylon"
                  placeholderTextColor={colors.textMuted}
                />

                <Text style={styles.fieldLabel}>Short Introduction</Text>
                <TextInput
                  value={newIntro}
                  onChangeText={setNewIntro}
                  style={[styles.input, styles.textArea]}
                  multiline={true}
                  placeholder="Describe this station on the aircraft..."
                  placeholderTextColor={colors.textMuted}
                />

                <Text style={styles.fieldLabel}>Display Order</Text>
                <TextInput
                  value={newOrder}
                  onChangeText={setNewOrder}
                  keyboardType="numeric"
                  style={styles.input}
                  placeholder="7"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              <View style={styles.mapPickerCol}>
                <Text style={styles.fieldLabel}>
                  Tap Aircraft to Pin Location
                </Text>
                <TouchableWithoutFeedback
                  onPress={e => {
                    const lx = e.nativeEvent.locationX;
                    const ly = e.nativeEvent.locationY;
                    setNewMapX(
                      Math.round((lx / MAP_BOX_WIDTH) * 300 * 10) / 10,
                    );
                    setNewMapY(
                      Math.round((ly / MAP_BOX_HEIGHT) * 500 * 10) / 10,
                    );
                  }}>
                  <View style={styles.miniJetBox}>
                    <Svg
                      width={MAP_BOX_WIDTH}
                      height={MAP_BOX_HEIGHT}
                      viewBox="0 0 300 500">
                      {/* Fuselage + Nose */}
                      <Path
                        d="M 150 22 C 164 24, 174 52, 175 96 L 175 348 C 175 372, 168 394, 158 468 C 154 476, 146 476, 142 468 C 132 394, 125 372, 125 348 L 125 96 C 126 52, 136 22, 150 22 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={2}
                      />
                      {/* Port Wing + Engines */}
                      <Path
                        d="M 125 150 L 14 234 L 14 256 L 44 252 L 125 242 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={2}
                      />
                      {/* Starboard Wing + Engines */}
                      <Path
                        d="M 175 150 L 286 234 L 286 256 L 256 252 L 175 242 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={2}
                      />
                      {/* Tail */}
                      <Path
                        d="M 139 412 L 80 456 L 80 468 L 143 450 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={1.8}
                      />
                      <Path
                        d="M 161 412 L 220 456 L 220 468 L 157 450 Z"
                        fill="rgba(11, 61, 145, 0.22)"
                        stroke={colors.accent}
                        strokeWidth={1.8}
                      />
                      {newMapX !== null && newMapY !== null ? (
                        <>
                          <Circle
                            cx={newMapX}
                            cy={newMapY}
                            r={16}
                            fill="rgba(217, 119, 6, 0.28)"
                            stroke={colors.highlight}
                            strokeWidth={2}
                          />
                          <Circle
                            cx={newMapX}
                            cy={newMapY}
                            r={8}
                            fill={colors.highlight}
                            stroke="#FFFFFF"
                            strokeWidth={2.5}
                          />
                        </>
                      ) : null}
                    </Svg>
                  </View>
                </TouchableWithoutFeedback>
                <Text style={styles.coordHint}>
                  {newMapX !== null && newMapY !== null
                    ? `Pinned at (${Math.round(newMapX)}, ${Math.round(newMapY)})`
                    : 'Tap anywhere on the jet silhouette'}
                </Text>
              </View>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                disabled={addSaving}
                onPress={() => setAddModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                disabled={addSaving}
                onPress={handleAddLocation}>
                <Text style={styles.saveBtnText}>
                  {addSaving ? 'Saving...' : 'Create Location'}
                </Text>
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
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    gap: spacing.md,
  },
  topHeaderHint: {
    flex: 1,
    color: colors.textMuted,
    fontSize: typography.bodySM,
  },
  addLocationBtn: {
    backgroundColor: colors.accent,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  addLocationBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  addModalCard: {
    width: 680,
    maxWidth: '94%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  addModalBodyRow: {
    flexDirection: 'row',
    gap: spacing.lg,
    alignItems: 'flex-start',
  },
  addFormCol: {
    flex: 1,
    gap: spacing.xs,
  },
  mapPickerCol: {
    alignItems: 'center',
    gap: 6,
  },
  miniJetBox: {
    width: MAP_BOX_WIDTH,
    height: MAP_BOX_HEIGHT,
    backgroundColor: '#EEF4FF',
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 12,
    overflow: 'hidden',
  },
  coordHint: {
    color: colors.highlight,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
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
  deleteBtn: {
    borderColor: colors.error,
    borderWidth: 1,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  deleteBtnText: {
    color: colors.error,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  pinMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  resetPinText: {
    color: colors.accent,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
    textDecorationLine: 'underline',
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

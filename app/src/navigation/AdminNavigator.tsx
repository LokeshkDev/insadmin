import React from 'react';
import {View} from 'react-native';
import {createStackNavigator} from '@react-navigation/stack';
import NavalJetBackdrop from '../components/NavalJetBackdrop/NavalJetBackdrop';
import AdminDashboardScreen from '../screens/AdminDashboardScreen';
import AdminLocationScreen from '../screens/AdminLocationScreen';
import AdminSectionScreen from '../screens/AdminSectionScreen';
import AdminGuidanceScreen from '../screens/AdminGuidanceScreen';
import AdminImageScreen from '../screens/AdminImageScreen';
import SyncStatusScreen from '../screens/SyncStatusScreen';
import UsbImportScreen from '../screens/UsbImportScreen';
import KioskInfoScreen from '../screens/KioskInfoScreen';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';

export type AdminStackParamList = {
  AdminDashboard: undefined;
  AdminLocation: undefined;
  AdminSection: {locationId?: string} | undefined;
  AdminGuidance: {locationId?: string} | undefined;
  AdminImages: {infoPointId?: string} | undefined;
  SyncStatus: undefined;
  UsbImport: undefined;
  KioskInfo: undefined;
};

const Stack = createStackNavigator<AdminStackParamList>();

const AdminNavigator: React.FC = () => {
  return (
    <View style={{flex: 1, backgroundColor: colors.background}}>
      <NavalJetBackdrop opacity={0.075} />
      <Stack.Navigator
        initialRouteName="AdminDashboard"
        screenOptions={{
          headerShown: true,
          gestureEnabled: false,
          headerStyle: {
            backgroundColor: colors.headerBg,
            borderBottomColor: colors.border,
            borderBottomWidth: 1,
            elevation: 0,
          },
          headerTintColor: colors.accent,
          headerTitleStyle: {
            color: colors.text,
            fontSize: typography.headingSM,
            fontWeight: typography.fontWeightBold,
          },
          headerBackTitleVisible: false,
          cardStyle: {backgroundColor: 'transparent'},
        }}>
      <Stack.Screen
        name="AdminDashboard"
        component={AdminDashboardScreen}
        options={{headerShown: false}}
      />
      <Stack.Screen
        name="AdminLocation"
        component={AdminLocationScreen}
        options={{title: 'Manage Aircraft Locations'}}
      />
      <Stack.Screen
        name="AdminSection"
        component={AdminSectionScreen}
        options={{title: 'Manage Sections & Info Points'}}
      />
      <Stack.Screen
        name="AdminGuidance"
        component={AdminGuidanceScreen}
        options={{title: 'Manage Directional Guidance'}}
      />
      <Stack.Screen
        name="AdminImages"
        component={AdminImageScreen}
        options={{title: 'Manage Station Images'}}
      />
      <Stack.Screen
        name="SyncStatus"
        component={SyncStatusScreen}
        options={{title: 'Online Content Synchronization'}}
      />
      <Stack.Screen
        name="UsbImport"
        component={UsbImportScreen}
        options={{title: 'USB / Local Package Import'}}
      />
      <Stack.Screen
        name="KioskInfo"
        component={KioskInfoScreen}
        options={{title: 'Device Settings & Kiosk Info'}}
      />
      </Stack.Navigator>
    </View>
  );
};

export default AdminNavigator;

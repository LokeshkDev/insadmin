import React from 'react';
import {createStackNavigator, StackCardInterpolationProps} from '@react-navigation/stack';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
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

const fadeSlideInterpolator = ({current}: StackCardInterpolationProps) => ({
  cardStyle: {
    opacity: current.progress,
    transform: [
      {
        translateX: current.progress.interpolate({
          inputRange: [0, 1],
          outputRange: [24, 0],
        }),
      },
    ],
  },
});

const AdminNavigator: React.FC = () => {
  return (
    <ScreenBackground>
      <Stack.Navigator
        initialRouteName="AdminDashboard"
        screenOptions={{
          headerShown: true,
          gestureEnabled: false,
          cardStyleInterpolator: fadeSlideInterpolator,
          transitionSpec: {
            open: {animation: 'timing', config: {duration: 240}},
            close: {animation: 'timing', config: {duration: 220}},
          },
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
    </ScreenBackground>
  );
};

export default AdminNavigator;

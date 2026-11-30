import React from 'react';
import {
  createStackNavigator,
  StackCardInterpolationProps,
  StackScreenProps,
} from '@react-navigation/stack';
import SplashScreen from '../screens/SplashScreen';
import EntryScreen from '../screens/EntryScreen';
import HomeScreen from '../screens/HomeScreen';
import MainScreen from '../screens/MainScreen';
import GuidanceScreen from '../screens/GuidanceScreen';
import LanguageScreen from '../screens/LanguageScreen';
import AdminLoginScreen from '../screens/AdminLoginScreen';
import ImageViewerModal, {
  ImageViewerItem,
} from '../components/ImageViewer/ImageViewer';
import {colors} from '../theme/colors';

export type VisitorStackParamList = {
  Splash: undefined;
  Entry: undefined;
  Home: {autoPlayWelcome?: boolean} | undefined;
  Main: {locationId?: string; sectionId?: string} | undefined;
  Guidance: undefined;
  ImageViewer: {images: ImageViewerItem[]; initialIndex?: number};
  Language: undefined;
  AdminLogin: undefined;
};

const fadeSlideInterpolator = ({current}: StackCardInterpolationProps) => ({
  cardStyle: {
    opacity: current.progress,
    transform: [
      {
        translateX: current.progress.interpolate({
          inputRange: [0, 1],
          outputRange: [28, 0],
        }),
      },
    ],
  },
});

const Stack = createStackNavigator<VisitorStackParamList>();

type ImageViewerScreenProps = StackScreenProps<
  VisitorStackParamList,
  'ImageViewer'
>;

const ImageViewerScreen: React.FC<ImageViewerScreenProps> = ({
  route,
  navigation,
}) => {
  const images = route.params?.images ?? [];
  const initialIndex = route.params?.initialIndex ?? 0;

  return (
    <ImageViewerModal
      visible={true}
      images={images}
      initialIndex={initialIndex}
      onClose={() => navigation.goBack()}
    />
  );
};

const VisitorNavigator: React.FC = () => {
  return (
    <Stack.Navigator
      initialRouteName="Splash"
      screenOptions={{
        headerShown: false,
        gestureEnabled: false,
        cardStyle: {backgroundColor: colors.background},
        cardStyleInterpolator: fadeSlideInterpolator,
        transitionSpec: {
          open: {animation: 'timing', config: {duration: 240}},
          close: {animation: 'timing', config: {duration: 220}},
        },
      }}>
      <Stack.Screen name="Splash" component={SplashScreen} />
      <Stack.Screen name="Entry" component={EntryScreen} />
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="Main" component={MainScreen} />
      <Stack.Screen name="Guidance" component={GuidanceScreen} />
      <Stack.Screen
        name="ImageViewer"
        component={ImageViewerScreen}
        options={{presentation: 'transparentModal'}}
      />
      <Stack.Screen
        name="Language"
        component={LanguageScreen}
        options={{presentation: 'transparentModal'}}
      />
      <Stack.Screen name="AdminLogin" component={AdminLoginScreen} />
    </Stack.Navigator>
  );
};

export default VisitorNavigator;

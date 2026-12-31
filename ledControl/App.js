import React, { useEffect } from 'react';
import { View } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome5, Octicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Sora_400Regular,
  Sora_500Medium,
  Sora_600SemiBold,
  Sora_700Bold,
} from '@expo-google-fonts/sora';

import HomeScreen from './screens/HomeScreen';
import ColorsScreen from './screens/ColorsScreen';
import AnimationsScreen from './screens/AnimationsScreen';
import InteractionsScreen from './screens/InteractionsScreen';
import FadeScreen from './components/FadeScreen';
import ActiveStatusBar from './components/ActiveStatusBar';

import { LedProvider, useLed } from './context/LedContext';
import { THEME } from './constants/theme';

SplashScreen.preventAutoHideAsync();

const Tab = createBottomTabNavigator();

const APP_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: THEME.bg.canvas,
    card: THEME.bg.surface,
    text: THEME.text.primary,
    border: THEME.border.subtle,
  },
};

function MainNavigator() {
  const insets = useSafeAreaInsets();
  const { accentColor } = useLed();
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <View style={{ flex: 1, backgroundColor: THEME.bg.canvas }}>
      <Tab.Navigator
        sceneContainerStyle={{ backgroundColor: THEME.bg.canvas }}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarStyle: {
            backgroundColor: '#0C0D11',
            borderTopWidth: 0,
            height: 62 + bottomPad,
            paddingBottom: bottomPad,
            paddingTop: 8,
            elevation: 0,
            shadowOpacity: 0,
          },
          tabBarLabelStyle: {
            fontFamily: THEME.fonts.medium,
            fontSize: 11,
            letterSpacing: 0.2,
          },
          tabBarIcon: ({ color }) => {
            if (route.name === 'Ana Sayfa') {
              return <Octicons name="home-fill" size={19} color={color} />;
            }
            if (route.name === 'Renkler') {
              return <FontAwesome5 name="palette" size={17} color={color} />;
            }
            if (route.name === 'Animasyonlar') {
              return <FontAwesome5 name="magic" size={17} color={color} />;
            }
            if (route.name === 'Etkileşim') {
              return <Octicons name="zap" size={19} color={color} />;
            }
            return null;
          },
          tabBarActiveTintColor: accentColor,
          tabBarInactiveTintColor: THEME.text.muted,
        })}
      >
        <Tab.Screen name="Ana Sayfa" children={() => <FadeScreen><HomeScreen /></FadeScreen>} />
        <Tab.Screen name="Renkler" children={() => <FadeScreen><ColorsScreen /></FadeScreen>} />
        <Tab.Screen name="Animasyonlar" children={() => <FadeScreen><AnimationsScreen /></FadeScreen>} />
        <Tab.Screen name="Etkileşim" children={() => <FadeScreen><InteractionsScreen /></FadeScreen>} />
      </Tab.Navigator>
      <ActiveStatusBar />
    </View>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    'Sora-Regular': Sora_400Regular,
    'Sora-Medium': Sora_500Medium,
    'Sora-SemiBold': Sora_600SemiBold,
    'Sora-Bold': Sora_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <LedProvider>
        <NavigationContainer theme={APP_THEME}>
          <StatusBar style="light" />
          <MainNavigator />
        </NavigationContainer>
      </LedProvider>
    </SafeAreaProvider>
  );
}

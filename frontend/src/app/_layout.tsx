import {
  CormorantGaramond_400Regular,
  CormorantGaramond_500Medium,
  CormorantGaramond_500Medium_Italic,
  CormorantGaramond_600SemiBold,
  CormorantGaramond_700Bold,
} from '@expo-google-fonts/cormorant-garamond';
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
} from '@expo-google-fonts/jetbrains-mono';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { VybeSplashOverlay } from '@/components/vybe/VybeSplashOverlay';
import {
  VybeColors,
  VybeFontFallbacks,
  VybeFonts,
} from '@/constants/vybe';

void SplashScreen.preventAutoHideAsync();

const VYBE_ROUTER_THEME = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: VybeColors.canvas,
    card: VybeColors.canvas,
    text: VybeColors.ink,
    border: VybeColors.hairline,
    primary: VybeColors.obsidian,
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    CormorantGaramond_400Regular,
    CormorantGaramond_500Medium,
    CormorantGaramond_500Medium_Italic,
    CormorantGaramond_600SemiBold,
    CormorantGaramond_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
  });

  const [fontTimeoutReached, setFontTimeoutReached] = useState(false);

  // Never block startup indefinitely if font loading stalls or errors
  useEffect(() => {
    const timer = setTimeout(() => {
      setFontTimeoutReached(true);
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const appReady = fontsLoaded || Boolean(fontError) || fontTimeoutReached;

  useEffect(() => {
    if (appReady) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [appReady]);

  if (!appReady) {
    return null;
  }

  const stackTitleFont = fontsLoaded
    ? VybeFonts.serifBold
    : VybeFontFallbacks.serif;

  return (
    <SafeAreaProvider>
      <ThemeProvider value={VYBE_ROUTER_THEME}>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: VybeColors.canvas },
            headerTintColor: VybeColors.ink,
            headerShadowVisible: false,
            headerTitleStyle: {
              fontFamily: stackTitleFont,
              fontSize: 22,
              color: VybeColors.ink,
            },
            headerBackTitleStyle: {
              fontFamily: fontsLoaded
                ? VybeFonts.sansMedium
                : VybeFontFallbacks.sans,
            },
            contentStyle: { backgroundColor: VybeColors.canvas },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="garment/[id]"
            options={{ title: 'Archive Piece', headerBackTitle: 'Back' }}
          />
          <Stack.Screen
            name="history"
            options={{ title: 'Wear Ledger', headerBackTitle: 'Back' }}
          />
        </Stack>
        <VybeSplashOverlay appReady={appReady} fontsReady={fontsLoaded} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

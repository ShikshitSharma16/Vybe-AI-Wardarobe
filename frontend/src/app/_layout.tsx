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
import { DefaultTheme, Stack, ThemeProvider, router, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { VybeSplashOverlay } from '@/components/vybe/VybeSplashOverlay';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import {
  VybeColors,
  VybeFontFallbacks,
  VybeFonts,
  getVybeSurfaceTheme,
} from '@/constants/vybe';

void SplashScreen.preventAutoHideAsync();

// Intentional light-first Atelier palette; AI Voice surfaces selectively opt into dark Obsidian tokens.
const lightSurface = getVybeSurfaceTheme('light');

const VYBE_ROUTER_THEME = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: lightSurface.canvas,
    card: lightSurface.canvas,
    text: lightSurface.textPrimary,
    border: lightSurface.border,
    primary: lightSurface.primaryActionBg,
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
      <AuthProvider>
        <RootNavigator
          appReady={appReady}
          fontsLoaded={fontsLoaded}
          stackTitleFont={stackTitleFont}
        />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator({
  appReady,
  fontsLoaded,
  stackTitleFont,
}: {
  appReady: boolean;
  fontsLoaded: boolean;
  stackTitleFont: string;
}) {
  const { user, loading } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (loading) return;
    const first = segments[0] as string;
    const onEntryAuthRoute = first === 'login' || first === 'register';
    const onRecoveryRoute =
      first === 'forgot-password' ||
      first === 'check-email' ||
      first === 'reset-password' ||
      first === 'password-reset-success';
    if (!user && !onEntryAuthRoute && !onRecoveryRoute) {
      router.replace('/login' as never);
    } else if (user && onEntryAuthRoute) {
      router.replace('/(tabs)');
    }
  }, [user, loading, segments]);

  return (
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
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="register" options={{ headerShown: false }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
        <Stack.Screen name="check-email" options={{ headerShown: false }} />
        <Stack.Screen name="reset-password" options={{ headerShown: false }} />
        <Stack.Screen name="password-reset-success" options={{ headerShown: false }} />
        <Stack.Screen
          name="garment/[id]"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="history"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="tryon"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="shopping-intelligence"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="edit-profile"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="my-style"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="my-activity"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="account-settings"
          options={{ headerShown: false }}
        />
      </Stack>
      <VybeSplashOverlay appReady={appReady} fontsReady={fontsLoaded} />
    </ThemeProvider>
  );
}

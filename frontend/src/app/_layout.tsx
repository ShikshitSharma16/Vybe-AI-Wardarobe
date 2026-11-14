import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { VybeTheme } from '@/constants/vybe';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <ThemeProvider value={DefaultTheme}>
      <StatusBar style="dark" />
      <AnimatedSplashOverlay />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: VybeTheme.background },
          headerTintColor: VybeTheme.ink,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: VybeTheme.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="garment/[id]"
          options={{ title: 'Garment Details', headerBackTitle: 'Back' }}
        />
        <Stack.Screen
          name="history"
          options={{ title: 'Outfit History', headerBackTitle: 'Back' }}
        />
      </Stack>
    </ThemeProvider>
  );
}

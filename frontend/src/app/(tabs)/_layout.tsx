import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/vybe/AppIcon';
import { isAndroid } from '@/utils/androidMaterial';
import {
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
  VybeRadii,
} from '@/constants/vybe';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 10);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: VybeColors.ink,
        tabBarInactiveTintColor: VybeColors.mutedSage,
        tabBarStyle: {
          backgroundColor: VybeColors.white,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: VybeColors.warmTaupe,
          height: VybeLayout.tabBarBaseHeight + bottomInset - 6,
          paddingBottom: bottomInset,
          paddingTop: 6,
          paddingHorizontal: 6,
          ...VybeElevation.atelierDock,
        },
        tabBarItemStyle: {
          minHeight: VybeLayout.accessibleTargetMin,
          justifyContent: 'center',
        },
        tabBarLabelStyle: {
          fontFamily: VybeFonts.sansSemiBold,
          fontSize: 10.5,
          letterSpacing: 0.3,
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home tab',
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconSlot, isAndroid && focused && styles.m3ActivePill]}>
              <AppIcon
                name="home"
                size={21}
                color={color}
                active={focused}
              />
              {!isAndroid && focused ? <View style={styles.activeDot} /> : null}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="wardrobe"
        options={{
          title: 'Wardrobe',
          tabBarAccessibilityLabel: 'Wardrobe tab',
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconSlot, isAndroid && focused && styles.m3ActivePill]}>
              <AppIcon
                name="hanger"
                size={21}
                color={color}
                active={focused}
              />
              {!isAndroid && focused ? <View style={styles.activeDot} /> : null}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="add"
        options={{
          title: 'Add',
          tabBarAccessibilityLabel: 'Add clothing tab',
          tabBarIcon: ({ focused }) => (
            <View
              style={[
                styles.addCenterPill,
                focused && styles.addCenterPillActive,
              ]}
            >
              <AppIcon
                name="add"
                size={20}
                color={focused ? VybeColors.canvas : VybeColors.white}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="outfits"
        options={{
          title: 'Outfits',
          tabBarAccessibilityLabel: 'Outfits Studio tab',
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconSlot, isAndroid && focused && styles.m3ActivePill]}>
              <AppIcon
                name="layers"
                size={21}
                color={color}
                active={focused}
              />
              {!isAndroid && focused ? <View style={styles.activeDot} /> : null}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarAccessibilityLabel: 'Profile tab',
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconSlot, isAndroid && focused && styles.m3ActivePill]}>
              <AppIcon
                name="person"
                size={21}
                color={color}
                active={focused}
              />
              {!isAndroid && focused ? <View style={styles.activeDot} /> : null}
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 28,
    minWidth: 50,
    borderRadius: VybeRadii.pill,
  },
  m3ActivePill: {
    backgroundColor: VybeColors.sageMist,
  },
  activeDot: {
    width: 5,
    height: 5,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.softGold,
    marginTop: 2,
  },
  addCenterPill: {
    width: 44,
    height: 30,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    borderWidth: 1,
    borderColor: VybeColors.softGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCenterPillActive: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.champagne,
  },
});

import { Tabs } from 'expo-router';

import { AppIcon } from '@/components/vybe/AppIcon';
import { VybeTheme } from '@/constants/vybe';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: VybeTheme.olivePrimary,
        tabBarInactiveTintColor: VybeTheme.mutedLight,
        tabBarStyle: {
          backgroundColor: VybeTheme.surface,
          borderTopColor: VybeTheme.border,
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => (
            <AppIcon
              name={{ ios: 'house.fill', android: 'home', web: 'home' }}
              size={22}
              color={color}
              fallback="⌂"
            />
          ),
        }}
      />
      <Tabs.Screen
        name="wardrobe"
        options={{
          title: 'Wardrobe',
          tabBarIcon: ({ color }) => (
            <AppIcon
              name={{ ios: 'hanger', android: 'checkroom', web: 'checkroom' }}
              size={22}
              color={color}
              fallback="👕"
            />
          ),
        }}
      />
      <Tabs.Screen
        name="add"
        options={{
          title: 'Add',
          tabBarIcon: ({ color }) => (
            <AppIcon
              name={{ ios: 'plus.circle.fill', android: 'add_circle', web: 'add_circle' }}
              size={24}
              color={color}
              fallback="+"
            />
          ),
        }}
      />
      <Tabs.Screen
        name="outfits"
        options={{
          title: 'Outfits',
          tabBarIcon: ({ color }) => (
            <AppIcon
              name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
              size={22}
              color={color}
              fallback="✦"
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => (
            <AppIcon
              name={{ ios: 'person.fill', android: 'person', web: 'person' }}
              size={22}
              color={color}
              fallback="☺"
            />
          ),
        }}
      />
    </Tabs>
  );
}


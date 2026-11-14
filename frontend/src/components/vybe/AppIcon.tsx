import { SymbolView, SymbolViewProps } from 'expo-symbols';
import { ColorValue, Text } from 'react-native';

import { VybeTheme } from '@/constants/vybe';

type AppIconProps = {
  name: SymbolViewProps['name'];
  size?: number;
  color?: ColorValue;
  fallback?: string;
};

export function AppIcon({
  name,
  size = 20,
  color = VybeTheme.ink,
  fallback = '•',
}: AppIconProps) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      fallback={<Text style={{ fontSize: size * 0.85, color }}>{fallback}</Text>}
    />
  );
}

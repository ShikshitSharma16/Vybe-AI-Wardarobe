import { useWindowDimensions } from 'react-native';

export type ResponsiveLayout = {
  width: number;
  height: number;
  isCompact: boolean;
  isTablet: boolean;
  isLandscape: boolean;
  horizontalGutter: number;
  maxContentWidth: number;
  wardrobeColumns: 2 | 3;
};

/**
 * Live viewport helper backed by useWindowDimensions().
 * Adapts smoothly to compact phones (<380px), standard phones (380-767px),
 * tablets/foldables (>=768px), split-screen, and orientation changes.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const isCompact = width < 380;
  const isTablet = width >= 768;
  const isLandscape = width > height;

  return {
    width,
    height,
    isCompact,
    isTablet,
    isLandscape,
    horizontalGutter: isCompact ? 16 : isTablet ? 32 : 20,
    maxContentWidth: isTablet ? 780 : 540,
    wardrobeColumns: isTablet || (isLandscape && width >= 640) ? 3 : 2,
  };
}

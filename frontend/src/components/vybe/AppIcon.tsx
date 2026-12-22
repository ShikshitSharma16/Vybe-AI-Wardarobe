import Ionicons from '@expo/vector-icons/Ionicons';
import { ComponentProps } from 'react';
import { ColorValue } from 'react-native';

import { VybeTheme } from '@/constants/vybe';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

export type AppIconPlatformName =
  | string
  | {
      ios?: string;
      android?: string;
      web?: string;
    };

type AppIconProps = {
  name: AppIconPlatformName;
  size?: number;
  color?: ColorValue;
  active?: boolean;
  /** Retained optional prop for backwards compatibility; no emoji fallback is rendered. */
  fallback?: string;
  accessibilityLabel?: string;
};

const ICON_PAIRS: Record<string, { default: IoniconName; active: IoniconName }> = {
  // Navigation tabs
  'house.fill': { default: 'home-outline', active: 'home' },
  home: { default: 'home-outline', active: 'home' },
  hanger: { default: 'shirt-outline', active: 'shirt' },
  checkroom: { default: 'shirt-outline', active: 'shirt' },
  'plus.circle.fill': { default: 'add-circle-outline', active: 'add-circle' },
  add_circle: { default: 'add-circle-outline', active: 'add-circle' },
  sparkles: { default: 'sparkles-outline', active: 'sparkles' },
  auto_awesome: { default: 'sparkles-outline', active: 'sparkles' },
  'person.fill': { default: 'person-outline', active: 'person' },
  person: { default: 'person-outline', active: 'person' },

  // Common UI actions
  menu: { default: 'menu-outline', active: 'menu' },
  send: { default: 'arrow-up', active: 'arrow-up' },
  chat: { default: 'chatbubble-ellipses-outline', active: 'chatbubble-ellipses' },
  scan: { default: 'scan-outline', active: 'scan' },
  wand: { default: 'color-wand-outline', active: 'color-wand' },
  plus: { default: 'add', active: 'add' },
  add: { default: 'add', active: 'add' },
  magnifyingglass: { default: 'search-outline', active: 'search' },
  search: { default: 'search-outline', active: 'search' },
  xmark: { default: 'close', active: 'close' },
  close: { default: 'close', active: 'close' },
  'chevron.right': { default: 'chevron-forward', active: 'chevron-forward' },
  chevron_right: { default: 'chevron-forward', active: 'chevron-forward' },
  'chevron.left': { default: 'chevron-back', active: 'chevron-back' },
  chevron_left: { default: 'chevron-back', active: 'chevron-back' },
  chevron_down: { default: 'chevron-down', active: 'chevron-down' },
  chevron_up: { default: 'chevron-up', active: 'chevron-up' },
  arrow_back: { default: 'arrow-back', active: 'arrow-back' },
  'clock.fill': { default: 'time-outline', active: 'time' },
  history: { default: 'time-outline', active: 'time' },
  edit: { default: 'create-outline', active: 'create' },
  trash: { default: 'trash-outline', active: 'trash' },
  refresh: { default: 'refresh-outline', active: 'refresh' },
  location: { default: 'location-outline', active: 'location' },
  cloud: { default: 'partly-sunny-outline', active: 'partly-sunny' },
  sunny: { default: 'sunny-outline', active: 'sunny' },
  rainy: { default: 'rainy-outline', active: 'rainy' },
  layers: { default: 'layers-outline', active: 'layers' },
  bag: { default: 'bag-handle-outline', active: 'bag-handle' },
  filter: { default: 'funnel-outline', active: 'funnel' },
  sliders: { default: 'options-outline', active: 'options' },
  grid: { default: 'grid-outline', active: 'grid' },
  camera: { default: 'camera-outline', active: 'camera' },
  eye: { default: 'eye-outline', active: 'eye' },
  image: { default: 'image-outline', active: 'image' },
  calendar: { default: 'calendar-outline', active: 'calendar' },
  star: { default: 'star-outline', active: 'star' },
  wallet: { default: 'wallet-outline', active: 'wallet' },
  pricetag: { default: 'pricetag-outline', active: 'pricetag' },
  settings: { default: 'settings-outline', active: 'settings' },
  logout: { default: 'log-out-outline', active: 'log-out' },

  // Media & camera
  'photo.on.rectangle': { default: 'images-outline', active: 'images' },
  photo_library: { default: 'images-outline', active: 'images' },
  'camera.fill': { default: 'camera-outline', active: 'camera' },
  photo_camera: { default: 'camera-outline', active: 'camera' },
  mic: { default: 'mic-outline', active: 'mic' },
  'stop.circle': { default: 'stop-circle-outline', active: 'stop-circle' },
  speaker: { default: 'volume-high-outline', active: 'volume-high' },

  // Feedback & status
  'hand.thumbsup': { default: 'thumbs-up-outline', active: 'thumbs-up' },
  thumb_up: { default: 'thumbs-up-outline', active: 'thumbs-up' },
  'hand.thumbsdown': { default: 'thumbs-down-outline', active: 'thumbs-down' },
  thumb_down: { default: 'thumbs-down-outline', active: 'thumbs-down' },
  checkmark: { default: 'checkmark', active: 'checkmark' },
  'checkmark.circle': {
    default: 'checkmark-circle-outline',
    active: 'checkmark-circle',
  },
  warning: { default: 'alert-circle-outline', active: 'alert-circle' },
  error: { default: 'close-circle-outline', active: 'close-circle' },
  info: {
    default: 'information-circle-outline',
    active: 'information-circle',
  },
};

const resolveVectorIconName = (
  name: AppIconPlatformName,
  active: boolean
): IoniconName => {
  const candidates =
    typeof name === 'string'
      ? [name]
      : [name.android, name.ios, name.web].filter(
          (val): val is string => Boolean(val)
        );

  for (const key of candidates) {
    const entry = ICON_PAIRS[key];
    if (entry) {
      return active ? entry.active : entry.default;
    }
  }

  return 'ellipse-outline';
};

export function AppIcon({
  name,
  size = 20,
  color = VybeTheme.ink,
  active = false,
  accessibilityLabel,
}: AppIconProps) {
  const iconName = resolveVectorIconName(name, active);
  return (
    <Ionicons
      name={iconName}
      size={size}
      color={color as string}
      accessibilityLabel={accessibilityLabel}
      accessible={Boolean(accessibilityLabel)}
    />
  );
}

import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';

export const colors = {
  turf: '#23783F',
  turfAlt: '#1D6B37',
  /** Hours that can't be booked: stripes where the turf is worn away. */
  worn: '#CBD3D6',
  wornAlt: '#C1CACE',
  chalk: '#FFFFFF',
  ink: '#14213D',
  muted: '#4D5872',
  line: '#CDD4E0',
  page: '#EEF1F6',
  /** Training-bib orange. Only for the main action and whatever is selected or held. */
  bib: '#FF8A1F',
  danger: '#A3271B',
  dangerPage: '#FBE6E3',
};

export const fonts = {
  body: 'AnekLatin-Regular',
  strong: 'AnekLatin-SemiBold',
  /** Condensed and heavy, like the numbers on a shirt. For names, times and prices. */
  display: 'AnekLatinCondensed-ExtraBold',
};

/** How wide a page's content gets on a large screen. */
export const PAGE_WIDTH = 1160;

/** True when there's room for two columns and tabs along the top. */
export const useWide = () => useWindowDimensions().width >= 900;

// Browsers only, and React Native has no types for these.
const web = (style: object): ViewStyle | undefined => (Platform.OS === 'web' ? style : undefined);
/** Always leaves room for the scroll bar, so centred content lines up on every page. */
export const steadyScroll = web({ scrollbarGutter: 'stable' });
export const thinScroll = web({ scrollbarWidth: 'thin' });
/** Stays in view while the column beside it scrolls. */
export const sticky = web({ position: 'sticky', top: 24 });

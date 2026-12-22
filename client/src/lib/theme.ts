import { useWindowDimensions } from 'react-native';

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

/** True when there's room for two columns and tabs along the top. */
export const useWide = () => useWindowDimensions().width >= 900;

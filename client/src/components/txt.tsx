import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, fonts } from '@/lib/theme';

type Props = TextProps & { variant?: keyof typeof variants; color?: string };

/** All text in the app goes through here, so sizes and fonts stay consistent. */
export function Txt({ variant = 'body', color = colors.ink, style, ...props }: Props) {
  const heading = variant === 'display' || variant === 'title' || variant === 'heading';
  return (
    <Text accessibilityRole={heading ? 'header' : undefined} {...props} style={[variants[variant], { color }, style]} />
  );
}

const variants = StyleSheet.create({
  display: { fontFamily: fonts.display, fontSize: 48, lineHeight: 50 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 35 },
  heading: { fontFamily: fonts.display, fontSize: 23, lineHeight: 27 },
  /** Same look as a heading, for times and numbers that aren't one. */
  figure: { fontFamily: fonts.display, fontSize: 23, lineHeight: 27 },
  body: { fontFamily: fonts.body, fontSize: 17, lineHeight: 24 },
  strong: { fontFamily: fonts.strong, fontSize: 17, lineHeight: 24 },
  small: { fontFamily: fonts.body, fontSize: 15, lineHeight: 20 },
});

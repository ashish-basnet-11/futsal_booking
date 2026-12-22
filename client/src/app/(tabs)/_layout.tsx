import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabIcon, type TabIconName } from '@/components/tab-icon';
import { Txt } from '@/components/txt';
import { useSession } from '@/lib/session';
import { colors, useWide } from '@/lib/theme';

export default function TabsLayout() {
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const owner = user?.role === 'Owner';

  return (
    // The tabs come first in the markup, so keyboards and screen readers reach them first.
    <Tabs style={{ flex: 1, flexDirection: wide ? 'column' : 'column-reverse', paddingTop: insets.top }}>
      <TabList style={wide ? styles.top : [styles.bottom, { paddingBottom: insets.bottom }]}>
        <TabTrigger name="courts" href="/" asChild>
          <TabButton icon="court" label="Courts" />
        </TabTrigger>
        <TabTrigger name="bookings" href="/bookings" asChild>
          <TabButton icon="bookings" label="My bookings" />
        </TabTrigger>
        {/* Always listed, because players reach this page from Account to add their first futsal. */}
        <TabTrigger name="owner" href="/owner" asChild>
          <TabButton icon="goal" label="My futsal" hidden={!owner} />
        </TabTrigger>
        <TabTrigger name="account" href="/account" asChild>
          <TabButton icon="account" label={user ? 'Account' : 'Log in'} />
        </TabTrigger>
      </TabList>
      <View style={styles.slot}>
        {/* By default it grows with its content, and long pages would cover the tabs. */}
        <TabSlot style={styles.screens} />
      </View>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & { icon: TabIconName; label: string; hidden?: boolean };

function TabButton({ icon, label, hidden, isFocused, ...props }: TabButtonProps) {
  const wide = useWide();
  const color = isFocused ? colors.turf : colors.muted;
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      aria-selected={isFocused}
      style={[wide ? styles.topTab : styles.bottomTab, hidden && styles.hidden]}>
      <TabIcon name={icon} color={color} />
      <Txt variant={wide ? 'strong' : 'small'} color={color} numberOfLines={1}>{label}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1, backgroundColor: colors.page },
  screens: { flex: 1 },
  top: {
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    justifyContent: 'flex-start',
    gap: 8,
  },
  bottom: { backgroundColor: colors.chalk, borderTopWidth: 1, borderTopColor: colors.line },
  topTab: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 48 },
  bottomTab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 9, paddingBottom: 7 },
  hidden: { display: 'none' },
});

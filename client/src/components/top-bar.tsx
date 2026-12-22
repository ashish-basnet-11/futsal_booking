import { Link, usePathname, type Href } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TabIcon, type TabIconName } from '@/components/tab-icon';
import { Txt } from '@/components/txt';
import { useSession } from '@/lib/session';
import { colors, PAGE_WIDTH, steadyScroll } from '@/lib/theme';

/**
 * The header of inner pages on wide screens. It looks the same as the tabs, so the navigation never
 * disappears, and adds a way back.
 */
export function TopBar({ onBack }: { onBack?: () => void }) {
  const { user } = useSession();
  const path = usePathname();
  return (
    <View>
      <View style={topBar.bar}>
        <BarLink href="/" icon="court" label="Courts" active={path.startsWith('/court/')} />
        <BarLink href="/bookings" icon="bookings" label="My bookings" />
        {user?.role === 'Owner' && <BarLink href="/owner" icon="goal" label="My futsal" active={path.startsWith('/owner/')} />}
        <BarLink href="/account" icon="account" label={user ? 'Account' : 'Log in'} active={path.startsWith('/admin')} last />
      </View>
      {onBack && (
        <View style={[styles.under, steadyScroll]}>
          <View style={styles.column}>
            <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}>
              <Txt variant="strong" color={colors.turf}>Back</Txt>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

function BarLink(props: { href: Href; icon: TabIconName; label: string; active?: boolean; last?: boolean }) {
  return (
    // `dismissTo` returns to the tabs underneath instead of opening them a second time.
    <Link href={props.href} dismissTo asChild>
      <BarItem icon={props.icon} label={props.label} active={props.active} style={StyleSheet.flatten([topBar.item, props.last && topBar.last])} />
    </Link>
  );
}

type BarItemProps = Omit<ComponentProps<typeof Pressable>, 'children'> & { icon: TabIconName; label: string; active?: boolean };

function BarItem({ icon, label, active, ...props }: BarItemProps) {
  const color = active ? colors.turf : colors.muted;
  return (
    <Pressable {...props}>
      <TabIcon name={icon} color={color} />
      <Txt variant="strong" color={color} numberOfLines={1}>{label}</Txt>
    </Pressable>
  );
}

/** Shared with the tabs. */
export const topBar = StyleSheet.create({
  bar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    gap: 8,
    paddingHorizontal: 8, // Each item adds 12, which lines the first one up with the list beside the map.
    paddingVertical: 6,
    backgroundColor: colors.chalk,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 48 },
  last: { marginLeft: 'auto' },
});

const styles = StyleSheet.create({
  under: { backgroundColor: colors.page, overflow: 'hidden' }, // Hidden, so it can leave room for a scroll bar too.
  column: { width: '100%', maxWidth: PAGE_WIDTH, alignSelf: 'center', paddingHorizontal: 32, paddingTop: 12, alignItems: 'flex-start' },
  back: { minHeight: 32, justifyContent: 'center', paddingRight: 12 },
});

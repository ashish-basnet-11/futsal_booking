import { Link, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text } from 'react-native';

import { SessionProvider, useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

// Opening a link straight to a court still gives a back button to the venue list.
export const unstable_settings = { anchor: 'index' };

function AccountLink() {
  const { user, loading, error } = useSession();
  if (loading) return null;
  const loggedOut = !user && !error;
  return (
    <Link href={loggedOut ? '/login' : '/bookings'} style={styles.link}>
      <Text>{loggedOut ? 'Log in' : 'My bookings'}</Text>
    </Link>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.pitch },
          headerTintColor: '#FFFFFF',
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.page },
        }}>
        <Stack.Screen name="index" options={{ title: 'Futsal Booking', headerRight: AccountLink }} />
        <Stack.Screen name="court/[id]" options={{ title: 'Book a slot', headerRight: AccountLink }} />
        <Stack.Screen name="bookings" options={{ title: 'My bookings' }} />
        <Stack.Screen name="owner/index" options={{ title: 'My futsal' }} />
        <Stack.Screen name="owner/venue" options={{ title: 'Futsal details' }} />
        <Stack.Screen name="owner/court" options={{ title: 'Court and prices' }} />
        <Stack.Screen name="owner/schedule/[id]" options={{ title: 'Schedule' }} />
        <Stack.Screen name="login" options={{ title: 'Log in' }} />
        <Stack.Screen name="register" options={{ title: 'Create account' }} />
      </Stack>
    </SessionProvider>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.ball, fontSize: 16, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 12 },
});

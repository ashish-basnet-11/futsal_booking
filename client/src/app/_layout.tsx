import { Link, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text } from 'react-native';

import { PlayerProvider } from '@/lib/player';
import { colors } from '@/lib/theme';

// Opening a link straight to a court still gives a back button to the venue list.
export const unstable_settings = { anchor: 'index' };

function MyBookingsLink() {
  return (
    <Link href="/bookings" style={styles.link}>
      <Text>My bookings</Text>
    </Link>
  );
}

export default function RootLayout() {
  return (
    <PlayerProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.pitch },
          headerTintColor: '#FFFFFF',
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.page },
        }}>
        <Stack.Screen name="index" options={{ title: 'Futsal Booking', headerRight: MyBookingsLink }} />
        <Stack.Screen name="court/[id]" options={{ title: 'Book a slot', headerRight: MyBookingsLink }} />
        <Stack.Screen name="bookings" options={{ title: 'My bookings' }} />
      </Stack>
    </PlayerProvider>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.ball, fontSize: 16, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 12 },
});

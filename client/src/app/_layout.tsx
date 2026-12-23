import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { TopBar } from '@/components/top-bar';
import { SessionProvider } from '@/lib/session';
import { colors, useWide } from '@/lib/theme';

// Opening a link straight to a court still gives a back button to the list of courts.
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const wide = useWide();
  const [loaded, error] = useFonts({
    'AnekLatin-Regular': require('../../assets/fonts/AnekLatin-Regular.ttf'),
    'AnekLatin-SemiBold': require('../../assets/fonts/AnekLatin-SemiBold.ttf'),
    'AnekLatinCondensed-ExtraBold': require('../../assets/fonts/AnekLatinCondensed-ExtraBold.ttf'),
  });
  if (!loaded && !error) return null;

  return (
    <SessionProvider>
      <StatusBar style="dark" />
      {/* Each screen shows its own large title, so on phones the header only holds the back button. */}
      <Stack
        screenOptions={{
          header: wide ? ({ back, navigation }) => <TopBar onBack={back && navigation.goBack} /> : undefined,
          headerTitle: '',
          headerStyle: { backgroundColor: colors.page },
          headerTintColor: colors.ink,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.page },
        }}>
        <Stack.Screen name="(tabs)" options={{ title: 'Futsal Booking', headerShown: false }} />
        <Stack.Screen name="court/[id]" options={{ title: 'Book a court' }} />
        <Stack.Screen name="pay/[id]" options={{ title: 'Finish your booking' }} />
        <Stack.Screen name="owner/venue" options={{ title: 'Futsal details' }} />
        <Stack.Screen name="owner/court" options={{ title: 'Court and prices' }} />
        <Stack.Screen name="owner/schedule/[id]" options={{ title: 'Bookings by day' }} />
        <Stack.Screen name="admin/index" options={{ title: 'Review futsals' }} />
        <Stack.Screen name="admin/[id]" options={{ title: 'Review a futsal' }} />
        <Stack.Screen name="login" options={{ title: 'Log in' }} />
        <Stack.Screen name="register" options={{ title: 'Create an account' }} />
      </Stack>
    </SessionProvider>
  );
}

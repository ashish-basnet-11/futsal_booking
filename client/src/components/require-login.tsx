import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, ErrorNote, Loading } from '@/components/ui';
import type { User } from '@/lib/api';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

/** Shows its content only to a logged-in user, and otherwise offers to log in. */
export function RequireLogin({ reason, children }: { reason: string; children: (user: User) => ReactNode }) {
  const { user, loading, error, retry } = useSession();
  const router = useRouter();

  if (loading) return <Loading />;
  if (error) return <ErrorNote message={error} onRetry={retry} />;
  if (user) return children(user);
  return (
    <View style={styles.loggedOut}>
      <Text style={styles.reason}>{reason}</Text>
      <Button label="Log in" onPress={() => router.push('/login')} />
    </View>
  );
}

const styles = StyleSheet.create({
  loggedOut: { gap: 16, alignItems: 'flex-start' },
  reason: { color: colors.text, fontSize: 16 },
});

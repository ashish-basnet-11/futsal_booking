import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, SecondaryButton } from '@/components/ui';
import type { User } from '@/lib/api';
import { useSession } from '@/lib/session';

/** Shows its content only to a logged-in user, and otherwise offers to log in. */
export function RequireLogin({ reason, children }: { reason: string; children: (user: User) => ReactNode }) {
  const { user, loading, error, retry } = useSession();
  const router = useRouter();

  if (loading) return <Loading />;
  if (error) return <ErrorNote message={error} onRetry={retry} />;
  if (user) return children(user);
  return (
    <View style={styles.loggedOut}>
      <Txt>{reason}</Txt>
      <View style={styles.actions}>
        <Button label="Log in" onPress={() => router.push('/login')} />
        <SecondaryButton label="Create an account" onPress={() => router.push('/register')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loggedOut: { gap: 16, alignItems: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
});

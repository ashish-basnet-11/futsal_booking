import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { Txt } from '@/components/txt';
import { ErrorNote, Page, SecondaryButton, columns } from '@/components/ui';
import type { User } from '@/lib/api';
import { useSession } from '@/lib/session';
import { colors, useWide } from '@/lib/theme';

export default function AccountScreen() {
  return (
    <Page>
      <RequireLogin reason="Log in to hold a court, or to list your own futsal.">
        {(user) => <Account key={user.id} user={user} />}
      </RequireLogin>
    </Page>
  );
}

function Account({ user }: { user: User }) {
  const { logout } = useSession();
  const router = useRouter();
  const wide = useWide();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setLeaving(true);
    setError(null);
    try {
      await logout();
    } catch (e) {
      setError((e as Error).message);
      setLeaving(false);
    }
  }

  const logOut = (
    <>
      {error && <ErrorNote message={error} />}
      <View style={styles.section}>
        <SecondaryButton label={leaving ? 'Logging out…' : 'Log out'} busy={leaving} onPress={leave} />
      </View>
    </>
  );

  return (
    <View style={[styles.account, wide && columns.row]}>
      <View style={[styles.account, wide && columns.side]}>
        <View>
          <Txt variant="display">{user.name}</Txt>
          <Txt color={colors.muted}>{user.email}</Txt>
        </View>
        {wide && logOut}
      </View>
      <View style={[styles.account, wide && columns.main]}>
        {user.role === 'Player' && (
          <View style={styles.section}>
            <Txt variant="heading">Do you run a futsal?</Txt>
            <Txt>List it here with your hours and prices, and players can book it online.</Txt>
            <SecondaryButton label="List my futsal" onPress={() => router.navigate('/owner')} />
          </View>
        )}
        {user.isAdmin && (
          <View style={styles.section}>
            <Txt variant="heading">Admin</Txt>
            <Txt>Check new futsals before players can see them.</Txt>
            <SecondaryButton label="Review futsals" onPress={() => router.push('/admin')} />
          </View>
        )}
      </View>
      {!wide && logOut}
    </View>
  );
}

const styles = StyleSheet.create({
  account: { gap: 20 },
  section: { gap: 12, alignItems: 'flex-start', paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.line },
});

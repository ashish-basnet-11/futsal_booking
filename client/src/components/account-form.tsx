import { Link, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, type TextInput } from 'react-native';

import { Txt } from '@/components/txt';
import { Button, ErrorNote, Field, Page } from '@/components/ui';
import { useSession } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';

type Input = ComponentRef<typeof TextInput>;

/** The log in and create account screens, which only differ by the name field and the wording. */
export function AccountForm({ mode }: { mode: 'login' | 'register' }) {
  const creating = mode === 'register';
  const session = useSession();
  const router = useRouter();
  const emailInput = useRef<Input>(null);
  const passwordInput = useRef<Input>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (creating) await session.register(name, email, password);
      else await session.login(email, password);
      // Back to whatever they were doing, such as holding a slot.
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  // Enter moves to the next empty field, or submits when the rest is filled in.
  function next(value: string, input: RefObject<Input | null>) {
    if (value) void submit();
    else input.current?.focus();
  }

  return (
    <Page narrow>
      <Txt variant="display">{creating ? 'Create an account' : 'Log in'}</Txt>
      {creating && (
        <Field
          label="Name"
          value={name}
          onChangeText={setName}
          autoComplete="name"
          maxLength={100}
          submitBehavior="submit"
          onSubmitEditing={() => next(email, emailInput)}
        />
      )}
      <Field
        ref={emailInput}
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        inputMode="email"
        submitBehavior="submit"
        onSubmitEditing={() => next(password, passwordInput)}
      />
      <Field
        ref={passwordInput}
        label={creating ? 'Password (at least 8 characters)' : 'Password'}
        value={password}
        onChangeText={setPassword}
        autoComplete={creating ? 'new-password' : 'current-password'}
        autoCapitalize="none"
        secureTextEntry
        maxLength={128}
        onSubmitEditing={submit}
      />
      {error && <ErrorNote message={error} />}
      <Button
        label={busy ? (creating ? 'Creating account…' : 'Logging in…') : creating ? 'Create account' : 'Log in'}
        busy={busy}
        onPress={submit}
      />
      {/* `replace`, so going back skips past the other form. */}
      <Link href={creating ? '/login' : '/register'} replace style={styles.link}>
        {creating ? 'Already have an account? Log in' : 'New here? Create an account'}
      </Link>
    </Page>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.turf, fontFamily: fonts.strong, fontSize: 17, paddingVertical: 12 },
});

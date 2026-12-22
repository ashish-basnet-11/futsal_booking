import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import * as api from '@/lib/api';
import { clearToken, loadToken, saveToken } from '@/lib/token-store';

type Session = {
  /** null means logged out. Only meaningful once `loading` is false and there's no `error`. */
  user: api.User | null;
  loading: boolean;
  /** Set when we couldn't find out whether the user is logged in, for example while offline. */
  error: string | null;
  retry: () => void;
  /** Asks the server for the user's details again, after something about them changed. */
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<api.User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const restore = useCallback(async () => {
    try {
      api.setToken(await loadToken());
      setUser(await api.getMe());
      setError(null);
    } catch (e) {
      if (e instanceof api.ApiError && e.status === 401) setError(null);
      else setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // The server can end a login at any time. When it says so, forget it here too.
    api.onLoggedOut(() => {
      api.setToken(null);
      setUser(null);
      void clearToken();
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set after the server answers
    void restore();
  }, [restore]);

  const session = useMemo<Session>(() => {
    async function start({ user, token }: api.Login) {
      if (token) {
        api.setToken(token);
        await saveToken(token);
      }
      setError(null);
      setUser(user);
    }
    return {
      user,
      loading,
      error,
      retry: () => {
        setLoading(true);
        void restore();
      },
      refresh: restore,
      login: async (email, password) => start(await api.login(email, password)),
      register: async (name, email, password) => start(await api.register(name, email, password)),
      logout: async () => {
        await api.logout();
        api.setToken(null);
        await clearToken();
        setUser(null);
      },
    };
  }, [user, loading, error, restore]);

  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider above it');
  return value;
}

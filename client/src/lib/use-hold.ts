import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ApiError, holdSlot } from '@/lib/api';
import { useSession } from '@/lib/session';

/** Holds a slot and goes on to paying for it. `onFailed` runs when the slot couldn't be held. */
export function useHold(onFailed: () => void) {
  const router = useRouter();
  const { user } = useSession();
  const [holding, setHolding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function hold(courtId: string, startsAt: string) {
    // Logging in comes back to this screen, with the slot still selected.
    if (!user) return router.push('/login');
    setHolding(true);
    setError(null);
    try {
      const { id } = await holdSlot(courtId, startsAt);
      router.dismissTo('/bookings'); // Where "back" goes from paying.
      router.push({ pathname: '/pay/[id]', params: { id } });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return router.push('/login');
      setError((e as Error).message);
      onFailed();
    } finally {
      setHolding(false);
    }
  }

  return {
    hold,
    holding,
    error,
    clearError: () => setError(null),
    label: holding ? 'Holding…' : user ? 'Hold court' : 'Log in to hold',
  };
}

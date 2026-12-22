import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

type State<T> = { key: string; data?: T; error?: string };

/**
 * Loads data whenever the screen comes into view or `key` changes. Answers that arrive
 * after the user has moved on (say, to another date) are ignored.
 * `load` may only depend on values that are part of `key`.
 */
export function useLoad<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<State<T>>({ key });
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      load(controller.signal).then(
        (data) => !controller.signal.aborted && setState({ key, data }),
        (error: Error) => !controller.signal.aborted && setState({ key, error: error.message }),
      );
      return () => controller.abort();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands in for `load`
    }, [key, attempt]),
  );

  const current = state.key === key ? state : { key };
  return { data: current.data, error: current.error, reload: () => setAttempt((n) => n + 1) };
}

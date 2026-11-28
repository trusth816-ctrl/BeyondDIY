import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs `fn` every `ms` while the screen is in focus and `active` is true.
 * Stops when the person leaves the screen, so it never polls in the background.
 */
export function useInterval(fn: () => void, ms: number, active = true) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useFocusEffect(
    useCallback(() => {
      if (!active) return undefined;
      const t = setInterval(() => ref.current(), ms);
      return () => clearInterval(t);
    }, [ms, active]),
  );
}

/** Whole seconds left until `iso`, updated every second (0 when passed or empty). */
export function useSecondsLeft(iso: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000)) : 0;
}

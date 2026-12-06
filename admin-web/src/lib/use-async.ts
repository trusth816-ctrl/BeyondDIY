import { useCallback, useEffect, useRef, useState } from 'react';

import { friendly } from './errors';

/** Loads data, with loading/error state and a reload function. Ignores results from older loads. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const run = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(fn, deps);
  const reload = useCallback(() => {
    const id = ++run.current;
    setLoading(true);
    setError(null);
    load()
      .then((d) => id === run.current && setData(d))
      .catch((e: unknown) => id === run.current && setError(friendly(e, 'This couldn’t be loaded. Try again.')))
      .finally(() => id === run.current && setLoading(false));
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, error, loading, reload };
}

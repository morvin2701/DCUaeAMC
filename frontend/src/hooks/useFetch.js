// Load data from the API with loading / error state and a reload() function.
//   const { data, loading, error, reload } = useFetch(() => customersApi.list({ search }), [search]);
import { useCallback, useEffect, useState } from 'react';

export function useFetch(fetcher, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true; // ignore the answer if the component unmounted or deps changed meanwhile
    setLoading(true);
    setError(null);
    fetcher()
      .then((res) => { if (alive) setData(res); })
      .catch((e) => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload, setData };
}

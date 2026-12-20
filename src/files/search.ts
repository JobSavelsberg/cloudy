import { useEffect, useState } from 'react';

import { errorMessage } from '@/store/data';
import type { Client, Drive, SearchResult } from '@/api/types';

const DEBOUNCE_MS = 400;
export const MIN_QUERY = 2;

type Outcome = { key: string; results: SearchResult[]; error: string | null };

export type Search = {
  /** False while the query is too short to search. */
  active: boolean;
  /** Results of the latest finished search; kept while the next one loads. */
  results: SearchResult[];
  error: string | null;
  loading: boolean;
};

/** Debounced search, scoped to a folder when drive+path are given. */
export function useSearch(client: Client, query: string, drive?: Drive, path?: string): Search {
  const q = query.trim();
  const key = q.length >= MIN_QUERY ? `${q}\n${drive?.id ?? ''}\n${path ?? ''}` : null;
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      client.search(q, drive, path).then(
        (results) => !cancelled && setOutcome({ key, results, error: null }),
        (e: unknown) => !cancelled && setOutcome({ key, results: [], error: errorMessage(e) }),
      );
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, q, client, drive, path]);

  const current = !!key && outcome?.key === key;
  return {
    active: !!key,
    results: key ? (outcome?.results ?? []) : [],
    error: current ? outcome.error : null,
    loading: !!key && !current,
  };
}

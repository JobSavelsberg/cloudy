import { useEffect, useState } from 'react';

import { errorMessage } from '@/store/data';
import type { Client, Drive, SearchResult } from '@/api/types';

export const DEBOUNCE_MS = 400;
export const MIN_QUERY_LENGTH = 2;

type Answer = { results: SearchResult[]; error: string | null };
type Outcome = Answer & { key: string };

export type Search = {
  /** False while the query is too short to search. */
  active: boolean;
  /** Results of the latest finished search; kept while the next one loads. */
  results: SearchResult[];
  error: string | null;
  loading: boolean;
};

/** What identifies a search: null while the query is too short. */
export function searchKey(query: string, drive?: Drive, path?: string): string | null {
  const q = query.trim();
  return q.length >= MIN_QUERY_LENGTH ? `${q}\n${drive?.id ?? ''}\n${path ?? ''}` : null;
}

/**
 * Searches once typing has paused for DEBOUNCE_MS. Returns a cancel function: after it, the
 * search doesn't start, or its answer is dropped, so an older answer never replaces a newer one.
 */
export function startSearch(
  client: Client,
  query: string,
  drive: Drive | undefined,
  path: string | undefined,
  done: (answer: Answer) => void,
): () => void {
  let cancelled = false;
  const timer = setTimeout(() => {
    client.search(query.trim(), drive, path).then(
      (results) => !cancelled && done({ results, error: null }),
      (e: unknown) => !cancelled && done({ results: [], error: errorMessage(e) }),
    );
  }, DEBOUNCE_MS);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

/** What the screen shows for the search `key`, given the last search that finished. */
export function searchState(key: string | null, last: Outcome | null): Search {
  const current = !!key && last?.key === key;
  return {
    active: !!key,
    results: key ? (last?.results ?? []) : [],
    error: current ? last.error : null,
    loading: !!key && !current,
  };
}

/** Debounced search, scoped to a folder when drive+path are given. */
export function useSearch(client: Client, query: string, drive?: Drive, path?: string): Search {
  const q = query.trim();
  const key = searchKey(q, drive, path);
  const [last, setLast] = useState<Outcome | null>(null);

  useEffect(() => {
    if (!key) return;
    return startSearch(client, q, drive, path, (answer) => setLast({ key, ...answer }));
  }, [key, q, client, drive, path]);

  return searchState(key, last);
}

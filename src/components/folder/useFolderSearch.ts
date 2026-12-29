import { useState } from 'react';

import { useClient } from '@/session/auth';
import { useSearch } from '@/files/search';
import type { Drive } from '@/api/types';

/** The search in a folder: open or not, what was typed, and what was found. */
export function useFolderSearch(drive: Drive, path: string) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const search = useSearch(useClient(), isOpen ? query : '', drive, path === '/' ? undefined : path);
  const close = () => {
    setIsOpen(false);
    setQuery('');
  };
  return { isOpen, open: () => setIsOpen(true), close, query, setQuery, search };
}

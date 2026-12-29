import type { ReactNode } from 'react';

import type { ScreenState } from '@/store/data';
import { EmptyState, Spinner } from '@/ui/indicators';

/**
 * Data from the server, once it is there: a spinner while it loads, and the error with Try again if
 * there is nothing to show. With older data on screen an error doesn't replace it.
 */
export function Loaded<T>({
  state: { data, error, refresh },
  errorTitle,
  children,
}: {
  state: Pick<ScreenState<T>, 'data' | 'error' | 'refresh'>;
  errorTitle: string;
  children: (data: T) => ReactNode;
}) {
  if (data !== undefined) return <>{children(data)}</>;
  if (error === null) return <Spinner />;
  return (
    <EmptyState
      icon="cloud-off-outline"
      title={errorTitle}
      body={error}
      action={{ title: 'Try again', onPress: refresh }}
    />
  );
}

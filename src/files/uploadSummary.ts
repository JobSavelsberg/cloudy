import type { UploadItem } from './uploadQueue';
import { countOf, type IconName } from '@/shared/format';

export type UploadSummary = {
  isActive: boolean;
  icon: IconName;
  title: string;
  body?: string;
  /** How far all of them together are, 0..1. */
  progress: number;
};

/** What the bar at the bottom says about the uploads; null if there are none. */
export function uploadSummary(items: readonly UploadItem[]): UploadSummary | null {
  if (!items.length) return null;
  const failed = items.filter((i) => i.status === 'error');
  const finished = items.filter((i) => i.status === 'done').length + failed.length;
  const current = items.find((i) => i.status === 'uploading');
  const progress = (finished + (current?.progress ?? 0)) / items.length;

  if (finished < items.length) {
    const isOne = items.length === 1;
    return {
      isActive: true,
      icon: 'cloud-upload-outline',
      title: isOne ? `Uploading ${items[0].name}` : `Uploading ${finished + 1} of ${items.length}`,
      body: isOne ? undefined : current?.name,
      progress,
    };
  }
  if (failed.length) {
    const title = failed.length === 1 ? `Couldn't upload ${failed[0].name}` : `${failed.length} uploads failed`;
    return { isActive: false, icon: 'alert-circle-outline', title, body: failed[0].error, progress };
  }
  const what = items.length === 1 ? items[0].name : countOf(items.length, 'file');
  return { isActive: false, icon: 'check-circle-outline', title: `Uploaded ${what}`, progress };
}

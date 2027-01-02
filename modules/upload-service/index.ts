import { type NativeModule, requireOptionalNativeModule } from 'expo';

/** What the notification says; `progress` is 0..1. */
export type UploadStatus = { title: string; body?: string; progress?: number };

declare class UploadServiceModule extends NativeModule<{ onCancel: () => void }> {
  /** Keeps the app running in the background. False if Android doesn't allow it now. */
  start(status: UploadStatus): boolean;
  update(status: UploadStatus): void;
  /** A notification afterwards, of how it went. */
  showResult(status: UploadStatus): void;
}

/** Runs while the service does; the service stops when its promise resolves. */
export const UPLOAD_TASK = 'CloudyUploads';

/** Null where there is no native code: in tests, on the web, and in an older development build. */
export const UploadService = requireOptionalNativeModule<UploadServiceModule>('UploadService');

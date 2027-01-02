import { AppRegistry, AppState, PermissionsAndroid, Platform } from 'react-native';

import { UploadBackground } from './uploadBackground';
import { cancelUploads, getUploads, onUploadsChange } from './uploads';
import { UPLOAD_TASK, UploadService } from '../../modules/upload-service';

let hasAsked = false;

/** Since Android 13 a notification needs permission. Without it uploads go on too, just not visibly. */
async function askForNotifications() {
  if (hasAsked || Platform.OS !== 'android' || Platform.Version < 33) return;
  hasAsked = true;
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
}

/** Connects the uploads to Android's service. Once, when the app starts: not tied to a screen. */
export function startUploadBackground() {
  if (!UploadService) return;
  const background = new UploadBackground(UploadService, () => AppState.currentState === 'active');
  AppRegistry.registerHeadlessTask(UPLOAD_TASK, () => background.task);
  UploadService.addListener('onCancel', cancelUploads);
  const changed = () => {
    if (getUploads().length) void askForNotifications();
    background.changed(getUploads());
  };
  onUploadsChange(changed);
  AppState.addEventListener('change', (state) => state === 'active' && changed());
}

package com.jobsavelsberg.uploadservice

import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Keeps Cloudy running while it uploads, also when it isn't on screen or was swiped away. The
 * uploading itself is in src/files/uploadQueue.ts: this runs it as a headless task, without which
 * React Native stops its timers in the background. The service ends when that task does.
 */
class UploadService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_CANCEL) {
      onCancel?.invoke()
      return START_NOT_STICKY
    }
    val notification = UploadNotifications.ongoing(this, latest)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(UploadNotifications.ONGOING_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(UploadNotifications.ONGOING_ID, notification)
    }
    isRunning = true
    super.onStartCommand(intent, flags, startId)
    // If Android does end the app, the uploads go on when it is opened again: they are saved
    return START_NOT_STICKY
  }

  override fun getTaskConfig(intent: Intent?) =
    HeadlessJsTaskConfig(TASK, Arguments.createMap(), 0, true)

  /** Android allows a limited time per day (6 hours) while the app isn't opened. */
  override fun onTimeout(startId: Int, fgsType: Int) {
    stopSelf()
  }

  override fun onDestroy() {
    isRunning = false
    super.onDestroy()
  }

  companion object {
    const val TASK = "CloudyUploads"
    const val ACTION_CANCEL = "com.jobsavelsberg.uploadservice.CANCEL"

    @Volatile var isRunning = false
    @Volatile var latest = UploadStatus()
    @Volatile var onCancel: (() -> Unit)? = null
  }
}

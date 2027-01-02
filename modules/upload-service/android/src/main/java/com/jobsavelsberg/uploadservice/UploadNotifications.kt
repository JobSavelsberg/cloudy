package com.jobsavelsberg.uploadservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** What the notification says. */
class UploadStatus : Record {
  @Field var title: String = ""

  @Field var body: String? = null

  /** 0..1, or null for no bar. */
  @Field var progress: Double? = null
}

internal object UploadNotifications {
  const val ONGOING_ID = 7201
  private const val RESULT_ID = 7202
  private const val ONGOING_CHANNEL = "uploads"
  private const val RESULT_CHANNEL = "upload-results"

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  private fun builder(context: Context, channel: String, name: String, importance: Int): Notification.Builder {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      @Suppress("DEPRECATION")
      return Notification.Builder(context)
    }
    manager(context).createNotificationChannel(NotificationChannel(channel, name, importance))
    return Notification.Builder(context, channel)
  }

  private fun openApp(context: Context): PendingIntent? =
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE)
    }

  /** While uploading: quiet, with the progress and a way to cancel. */
  fun ongoing(context: Context, status: UploadStatus): Notification {
    val cancel = PendingIntent.getService(
      context,
      1,
      Intent(context, UploadService::class.java).setAction(UploadService.ACTION_CANCEL),
      PendingIntent.FLAG_IMMUTABLE,
    )
    val builder = builder(context, ONGOING_CHANNEL, "Uploads", NotificationManager.IMPORTANCE_LOW)
      .setSmallIcon(android.R.drawable.stat_sys_upload)
      .setContentTitle(status.title)
      .setContentText(status.body)
      .setContentIntent(openApp(context))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .addAction(Notification.Action.Builder(null, "Cancel", cancel).build())
    status.progress?.let { builder.setProgress(100, (it * 100).toInt(), false) }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    }
    return builder.build()
  }

  fun update(context: Context, status: UploadStatus) = manager(context).notify(ONGOING_ID, ongoing(context, status))

  /** Afterwards: how it went. Goes away when tapped. */
  fun result(context: Context, status: UploadStatus) {
    val notification = builder(context, RESULT_CHANNEL, "Finished uploads", NotificationManager.IMPORTANCE_DEFAULT)
      .setSmallIcon(android.R.drawable.stat_sys_upload_done)
      .setContentTitle(status.title)
      .setContentText(status.body)
      .setContentIntent(openApp(context))
      .setAutoCancel(true)
      .build()
    manager(context).notify(RESULT_ID, notification)
  }
}

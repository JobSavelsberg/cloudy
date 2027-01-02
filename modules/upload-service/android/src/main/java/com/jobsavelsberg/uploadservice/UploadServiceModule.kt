package com.jobsavelsberg.uploadservice

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UploadServiceModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("UploadService")
    Events("onCancel")

    OnCreate { UploadService.onCancel = { sendEvent("onCancel") } }
    OnDestroy { UploadService.onCancel = null }

    // Whether it started: Android refuses it while the app isn't on screen, or after its daily time is up
    Function("start") { status: UploadStatus ->
      UploadService.latest = status
      try {
        ContextCompat.startForegroundService(context, Intent(context, UploadService::class.java))
        true
      } catch (e: IllegalStateException) {
        false
      }
    }

    Function("update") { status: UploadStatus ->
      UploadService.latest = status
      if (UploadService.isRunning) UploadNotifications.update(context, status)
    }

    Function("showResult") { status: UploadStatus -> UploadNotifications.result(context, status) }
  }
}

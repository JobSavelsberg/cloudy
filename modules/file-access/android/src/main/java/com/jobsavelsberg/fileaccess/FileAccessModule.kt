package com.jobsavelsberg.fileaccess

import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lasting access to a file picked in another app, so an upload can go on after a restart. */
class FileAccessModule : Module() {
  private val resolver
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).contentResolver

  override fun definition() = ModuleDefinition {
    Name("FileAccess")

    // Whether it worked: not every app that offers files allows it
    Function("keep") { uri: String ->
      try {
        resolver.takePersistableUriPermission(Uri.parse(uri), Intent.FLAG_GRANT_READ_URI_PERMISSION)
        true
      } catch (e: SecurityException) {
        false
      }
    }

    // Android keeps only a limited number of these
    Function("release") { uri: String ->
      try {
        resolver.releasePersistableUriPermission(Uri.parse(uri), Intent.FLAG_GRANT_READ_URI_PERMISSION)
      } catch (_: SecurityException) {
      }
    }
  }
}

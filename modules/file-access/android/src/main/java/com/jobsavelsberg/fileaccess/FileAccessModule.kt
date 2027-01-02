package com.jobsavelsberg.fileaccess

import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.FileNotFoundException
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * For uploading files, also ones picked in another app: lasting access, so an upload can go on after
 * a restart, and a checksum, so the server can tell whether everything arrived.
 */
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

    // Expo only has this on the JS thread, which would freeze the app for a big file
    AsyncFunction("sha1") Coroutine { uri: String ->
      withContext(Dispatchers.IO) {
        val digest = MessageDigest.getInstance("SHA-1")
        val input = resolver.openInputStream(Uri.parse(uri)) ?: throw FileNotFoundException(uri)
        input.use {
          val buffer = ByteArray(256 * 1024)
          while (true) {
            val count = it.read(buffer)
            if (count == -1) break
            digest.update(buffer, 0, count)
          }
        }
        digest.digest().joinToString("") { byte -> "%02x".format(byte) }
      }
    }
  }
}

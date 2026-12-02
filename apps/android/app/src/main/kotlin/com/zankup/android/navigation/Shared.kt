package com.zankup.android.navigation

import android.content.Intent
import android.net.Uri
import androidx.core.content.IntentCompat

/**
 * The files another app shares with Zankup, which Import uploads. Only content URIs: a `file:` one
 * could point at the app's own private files.
 */
fun Intent.sharedFiles(): List<Uri> {
    val uris = when (action) {
        Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(this, Intent.EXTRA_STREAM, Uri::class.java))
        Intent.ACTION_SEND_MULTIPLE ->
            IntentCompat.getParcelableArrayListExtra(this, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
        else -> emptyList()
    }
    return uris.filter { it.scheme == "content" }
}

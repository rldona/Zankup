package com.zankup.android.shell

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zankup.android.settings.welcome.WelcomeModel
import com.zankup.android.settings.welcome.WelcomeScreen
import com.zankup.android.tools.ImportScreen
import kotlinx.coroutines.launch

/**
 * The Welcome (OS-808) before the rest of the app, for an account that has not finished it; everyone else
 * goes straight to [app]. It is asked again on coming back: it may have been finished on the web.
 */
@Composable
internal fun WelcomeGate(app: @Composable () -> Unit) {
    val model: WelcomeModel = hiltViewModel()
    val me by model.me.state.collectAsStateWithLifecycle(initialValue = null)
    LaunchedEffect(Unit) { model.me.refreshIfStale() }
    val person = me?.data
    if (person?.welcomed != false) {
        app()
        return
    }
    val scope = rememberCoroutineScope()
    var importing by rememberSaveable { mutableStateOf(false) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { scope.launch { model.refresh() } }
    if (importing) {
        val close = {
            importing = false
            scope.launch { model.refreshWelcome() }
            Unit
        }
        BackHandler(onBack = close)
        ImportScreen(onBack = close, onOpenActivity = {})
    } else {
        WelcomeScreen(person, model, onImport = { importing = true })
    }
}

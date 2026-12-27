package com.zankup.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.zankup.android.data.Reachability
import com.zankup.android.designsystem.theme.ZankupTheme
import com.zankup.android.healthconnect.HealthConnect
import com.zankup.android.navigation.sharedFiles
import com.zankup.android.push.Push
import com.zankup.android.session.Prompter
import com.zankup.android.session.Session
import com.zankup.android.session.SessionState
import com.zankup.android.shell.Root
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import kotlinx.coroutines.launch

/**
 * The only activity. A FragmentActivity because Android's biometric prompt needs one. The fingerprint is
 * asked for over the splash's look, as the React Native app does.
 */
@AndroidEntryPoint
class MainActivity : FragmentActivity() {
    @Inject lateinit var session: Session

    @Inject lateinit var reachability: Reachability

    @Inject lateinit var settings: com.zankup.android.data.UserSettings

    @Inject lateinit var healthConnect: HealthConnect

    @Inject lateinit var appearance: com.zankup.android.data.Appearance

    @Inject lateinit var widget: com.zankup.android.widget.WidgetRefresh

    /** The link that opened the app (or reached it while open), handed to the navigation once signed in. */
    private var link by mutableStateOf<Intent?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        // Not kept on screen while the session is decided: Root draws the same look, so the first frame
        // (what Android counts as the start) comes at once and the fingerprint is asked for over it.
        installSplashScreen()
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        Perf.install(window)
        // Shared files are taken once: a recreated activity gets the same intent again.
        link = intent.takeIf { it.opensSomething() && (savedInstanceState == null || it.sharedFiles().isEmpty()) }
        if (session.current.value == SessionState.Starting) {
            lifecycleScope.launch { session.unlock(Prompter(this@MainActivity)) }
        }
        // Health Connect, once this account has read it: what is new each time the app comes to the front, at most hourly.
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                session.current.collect { state ->
                    when (state) {
                        is SessionState.SignedIn -> {
                            runCatching { healthConnect.readAndSend(state.api) }
                            // The widget too: what it shows is fresh whenever the app is opened.
                            runCatching { widget.refresh(state.api) }
                        }
                        SessionState.SignedOut -> {
                            runCatching { widget.clear() }
                            runCatching { healthConnect.forget() }
                        }
                        else -> Unit
                    }
                }
            }
        }
        setContent {
            val theme by appearance.theme.collectAsStateWithLifecycle()
            ZankupTheme(choice = com.zankup.android.designsystem.theme.ThemeChoice.fromKey(theme)) {
                Root(session, reachability, settings, link, onLinkHandled = { link = null })
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.opensSomething()) link = intent
    }

    override fun onResume() {
        super.onResume()
        Perf.setTracking(true)
    }

    override fun onPause() {
        Perf.setTracking(false)
        super.onPause()
    }

    /** A link (`zankup-next://…`), a notification's web path or files shared by another app. */
    private fun Intent.opensSomething() = data != null || hasExtra(Push.EXTRA_URL) || sharedFiles().isNotEmpty()
}

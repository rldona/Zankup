package com.zankup.android.settings.welcome

import androidx.lifecycle.ViewModel
import com.zankup.android.api.endpoints.AuthApi
import com.zankup.android.api.endpoints.SyncApi
import com.zankup.android.api.endpoints.WelcomeApi
import com.zankup.android.api.model.KeyStatus
import com.zankup.android.api.model.Me
import com.zankup.android.api.model.PreferencesUpdate
import com.zankup.android.api.model.ProfileUpdate
import com.zankup.android.api.model.SyncRequest
import com.zankup.android.api.model.Welcome
import com.zankup.android.data.Loadable
import com.zankup.android.data.Store
import com.zankup.android.data.UserSettings
import com.zankup.android.network.ApiResult
import com.zankup.android.network.call
import com.zankup.android.session.Session
import com.zankup.android.settings.more.ServiceSettings
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The first run of a new account (OS-808). [me] is the profile every screen reads: once it says
 * `welcomed`, the app opens. Each step saves to its usual place, so leaving halfway loses nothing.
 */
@HiltViewModel
class WelcomeModel
@Inject
constructor(
    private val store: Store,
    private val session: Session,
    val service: ServiceSettings,
    settings: UserSettings
) : ViewModel() {
    val settings = settings.query

    val me = store.query(ME, Me.serializer()) { api -> call { api.service<AuthApi>().getMe() } }

    private val welcomeState = MutableStateFlow(Loadable<Welcome>())
    val welcome: StateFlow<Loadable<Welcome>> = welcomeState.asStateFlow()

    /** Also on coming back to the app: the Welcome may have been finished on the web. */
    suspend fun refresh() {
        me.refresh()
        settings.refresh()
        refreshWelcome()
        service.refreshKeys()
    }

    suspend fun refreshWelcome() {
        val api = session.api ?: return
        welcomeState.value = when (val r = call { api.service<WelcomeApi>().getWelcome() }) {
            is ApiResult.Ok -> Loadable(r.value)
            is ApiResult.Failure -> welcomeState.value.copy(failure = r)
        }
    }

    /** Null when saved, else why not. */
    internal suspend fun save(you: You): ApiResult.Failure? {
        val api = session.api ?: return ApiResult.SignedOut
        val body = ProfileUpdate(
            displayName = you.name,
            birthDate = you.birthDate,
            weightKg = you.weightKg,
            sports = you.sports.map { sport -> ProfileUpdate.Sports.entries.first { it.value == sport.key } }
        )
        when (val r = call { api.service<AuthApi>().updateMe(body) }) {
            is ApiResult.Ok -> store.put(ME, Me.serializer(), r.value)
            is ApiResult.Failure -> return r
        }
        (service.patchSettings(PreferencesUpdate(hrMax = you.hrMax)) as? ApiResult.Failure)?.let { return it }
        refreshWelcome()
        return null
    }

    suspend fun saveKey(name: KeyStatus.Name, value: String, expiresOn: String?) =
        service.saveKey(name, value, expiresOn).also { refreshWelcome() }

    suspend fun deleteKey(name: KeyStatus.Name) = service.deleteKey(name).also { refreshWelcome() }

    /** Garmin's whole history, or its last 30 days, in the background. */
    suspend fun bring(history: Boolean): ApiResult.Failure? {
        val api = session.api ?: return ApiResult.SignedOut
        return call { api.service<SyncApi>().startSync(SyncRequest(history = history)) } as? ApiResult.Failure
    }

    /** The Welcome is over: the answer says so, and the app opens. */
    suspend fun finish(): ApiResult.Failure? {
        val api = session.api ?: return ApiResult.SignedOut
        return when (val r = call { api.service<WelcomeApi>().finishWelcome() }) {
            is ApiResult.Ok -> {
                store.put(ME, Me.serializer(), r.value)
                null
            }
            is ApiResult.Failure -> r
        }
    }

    suspend fun signOut() = session.signOut()

    private companion object {
        const val ME = "auth/me"
    }
}

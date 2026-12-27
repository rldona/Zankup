package com.zankup.android.data

import com.zankup.android.api.endpoints.WelcomeApi
import com.zankup.android.api.model.Welcome
import com.zankup.android.network.call
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

/**
 * What the account already has (`GET /api/welcome`): Home's first steps (OS-810) and which sections still
 * show sample data (OS-809). Null until it is known.
 */
@Singleton
class AccountState
@Inject
constructor(private val store: Store) {
    private val query = store.query("welcome", Welcome.serializer()) { api ->
        call { api.service<WelcomeApi>().getWelcome() }
    }

    val state: Flow<Welcome?> = query.state.map { it.data }

    /**
     * Asked again each time a screen opens while something is missing, as it may have just been done
     * elsewhere. When the first activity is here, what was kept without it is fetched again.
     */
    suspend fun refresh(force: Boolean = false) {
        val before = state.first()
        if (force || before == null || !before.complete) query.refresh() else query.refreshIfStale()
        if (before?.activities == false && state.first()?.activities == true) store.refreshActivityData()
    }
}

private val Welcome.complete get() = activities && health == true && goal == true && missing.isEmpty()

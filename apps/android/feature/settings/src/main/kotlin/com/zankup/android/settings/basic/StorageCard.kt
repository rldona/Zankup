package com.zankup.android.settings.basic

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.zankup.android.api.endpoints.KeysApi
import com.zankup.android.api.model.PersonStorage
import com.zankup.android.api.model.StorageOut
import com.zankup.android.designsystem.theme.ZankupTheme
import com.zankup.android.network.ApiResult
import com.zankup.android.network.call
import com.zankup.android.session.ApiSource
import com.zankup.android.settings.R
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** How much room each person's data takes (OS-811). Other people's figures: never kept on the phone. */
@HiltViewModel
class StorageModel
@Inject
constructor(private val source: ApiSource) : ViewModel() {
    private val state = MutableStateFlow<StorageOut?>(null)
    val storage: StateFlow<StorageOut?> = state.asStateFlow()

    init {
        viewModelScope.launch {
            val api = source.api ?: return@launch
            // Anyone but the admin gets a 403, and sees no card.
            state.value = (call { api.service<KeysApi>().getInstanceStorage() } as? ApiResult.Ok)?.value
        }
    }
}

@Composable
internal fun StorageCard(model: StorageModel = hiltViewModel()) {
    val storage by model.storage.collectAsStateWithLifecycle()
    val data = storage ?: return
    SettingsCard(stringResource(R.string.set_storage_title)) {
        SettingsNote(stringResource(R.string.set_storage_help))
        data.people.forEach { PersonRow(it) }
        SettingsNote(stringResource(R.string.set_storage_database, dataSize(data.database.toLong())))
        SettingsNote(whereFilesAre(data))
    }
}

/** The room left on the server's disk or, with object storage (OS-813), whether anything is still on it. */
@Composable
private fun whereFilesAre(data: StorageOut): String {
    val free = data.diskFree
    val total = data.diskTotal
    val toMove = data.toMove ?: 0
    return when {
        free != null && total != null ->
            stringResource(R.string.set_storage_disk, dataSize(free.toLong()), dataSize(total.toLong()))
        toMove > 0 -> stringResource(R.string.set_storage_moving, toMove)
        else -> stringResource(R.string.set_storage_moved)
    }
}

@Composable
private fun PersonRow(person: PersonStorage) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f)) {
            Text(
                person.displayName ?: person.email,
                style = MaterialTheme.typography.titleSmall,
                color = ZankupTheme.colors.fg
            )
            if (person.displayName != null) SettingsNote(person.email)
            SettingsNote(stringResource(R.string.set_storage_count, person.activities.toString()))
            SettingsNote(
                stringResource(
                    R.string.set_storage_detail,
                    dataSize(person.originals.toLong()),
                    dataSize(person.photos.toLong()),
                    dataSize(person.series.toLong())
                )
            )
            if (person.temporary.toLong() > 0) {
                SettingsNote(stringResource(R.string.set_storage_temporary, dataSize(person.temporary.toLong())))
            }
        }
        Text(
            dataSize(person.total.toLong()),
            style = MaterialTheme.typography.titleSmall,
            color = ZankupTheme.colors.fg
        )
    }
}

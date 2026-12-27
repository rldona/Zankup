package com.zankup.android.settings.welcome

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zankup.android.api.model.KeyStatus
import com.zankup.android.api.model.Me
import com.zankup.android.designsystem.brand.Wordmark
import com.zankup.android.designsystem.components.ErrorState
import com.zankup.android.designsystem.components.Skeleton
import com.zankup.android.designsystem.components.ZankupChip
import com.zankup.android.designsystem.components.ZankupTopBar
import com.zankup.android.designsystem.theme.ZankupTheme
import com.zankup.android.domain.Sport
import com.zankup.android.network.ApiResult
import com.zankup.android.settings.R
import com.zankup.android.settings.more.Badge
import com.zankup.android.settings.more.KeyEditor
import com.zankup.android.settings.more.MoreCard
import com.zankup.android.settings.more.MoreLogic
import com.zankup.android.settings.more.Note
import com.zankup.android.settings.more.failureText
import com.zankup.android.ui.sportName
import java.time.LocalDate
import kotlinx.coroutines.launch

private const val GARMIN_KEYS = "https://connect.garmin.com/app/settings/personalApiToken"
private const val STRAVA_ACCOUNT = "https://www.strava.com/settings/profile"
private const val ANTHROPIC_KEYS = "https://console.anthropic.com/settings/keys"
private const val RESEND_KEYS = "https://resend.com/api-keys"

/**
 * The first run of a new account (OS-808), as on the web: who you are, where your activities come from
 * and what is optional. [onImport] opens the import screen over it.
 */
@Composable
fun WelcomeScreen(me: Me, model: WelcomeModel, onImport: () -> Unit) {
    val scope = rememberCoroutineScope()
    val welcome by model.welcome.collectAsStateWithLifecycle()
    var picked by rememberSaveable { mutableStateOf<WelcomeStep?>(null) }
    val state = welcome.data
    // Decided once: saving a key must not jump to the next step under the finger.
    LaunchedEffect(state != null) { if (picked == null && state != null) picked = WelcomeLogic.step(state) }
    val step = picked
    val scroll = rememberScrollState()
    LaunchedEffect(step) { scroll.scrollTo(0) }
    BackHandler(step == WelcomeStep.ACTIVITIES || step == WelcomeStep.OPTIONAL) {
        picked = WelcomeStep.entries[step!!.ordinal - 1]
    }
    Column(
        Modifier
            .fillMaxSize()
            .background(ZankupTheme.colors.page)
            .safeDrawingPadding()
            .imePadding()
            .verticalScroll(scroll)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Wordmark(height = 20.dp)
            TextButton(onClick = { scope.launch { model.signOut() } }) {
                Text(stringResource(R.string.setw_nav_signOut))
            }
        }
        Text(
            stringResource(R.string.setw_welcome_title),
            style = MaterialTheme.typography.headlineSmall,
            color = ZankupTheme.colors.fg
        )
        if (step == null || state == null) {
            if (welcome.failure != null) {
                ErrorState(onRetry = { scope.launch { model.refresh() } })
            } else {
                Skeleton(Modifier.fillMaxWidth(), height = 240.dp)
            }
            return@Column
        }
        Note(stringResource(R.string.setw_welcome_stepOf, step.ordinal + 1))
        Text(
            stringResource(
                when (step) {
                    WelcomeStep.YOU -> R.string.setw_welcome_step_you
                    WelcomeStep.ACTIVITIES -> R.string.setw_welcome_step_activities
                    WelcomeStep.OPTIONAL -> R.string.setw_welcome_step_optional
                }
            ),
            style = MaterialTheme.typography.titleLarge,
            color = ZankupTheme.colors.fg,
            modifier = Modifier.semantics { heading() }
        )
        when (step) {
            WelcomeStep.YOU -> YouStep(me, model) { picked = WelcomeStep.ACTIVITIES }
            WelcomeStep.ACTIVITIES -> ActivitiesStep(
                ready = WelcomeLogic.activitiesReady(state),
                garmin = state.garmin,
                admin = me.isAdmin == true,
                model = model,
                onImport = onImport,
                onBack = { picked = WelcomeStep.YOU },
                onNext = { picked = WelcomeStep.OPTIONAL }
            )
            WelcomeStep.OPTIONAL -> OptionalStep(model) { picked = WelcomeStep.ACTIVITIES }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun YouStep(me: Me, model: WelcomeModel, onNext: () -> Unit) {
    val scope = rememberCoroutineScope()
    val today = remember { LocalDate.now() }
    var form by remember {
        mutableStateOf(
            YouForm(
                name = me.displayName.orEmpty(),
                birth = me.birthDate?.let(MoreLogic::toDayMonthYear).orEmpty(),
                weight = me.weightKg?.toString()?.removeSuffix(".0").orEmpty(),
                sports = Sport.entries.filter { s -> me.sports.orEmpty().any { it.value == s.key } }.toSet()
            )
        )
    }
    val settings by model.settings.state.collectAsStateWithLifecycle(initialValue = null)
    val savedMax = settings?.data?.hrMax
    LaunchedEffect(savedMax) { if (savedMax != null && form.hrMax.isEmpty()) form = form.copy(hrMax = "$savedMax") }
    var saving by remember { mutableStateOf(false) }
    var incomplete by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<ApiResult.Failure?>(null) }
    val estimate = WelcomeLogic.estimatedMaxHr(form.birth, today)
    MoreCard(null) {
        Note(stringResource(R.string.setw_welcome_you_help))
        OutlinedTextField(
            form.name,
            { form = form.copy(name = it.take(120)) },
            label = { Text(stringResource(R.string.setw_profile_name)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            form.birth,
            { form = form.copy(birth = MoreLogic.typeDayMonthYear(it)) },
            label = { Text(stringResource(R.string.setw_profile_birth)) },
            placeholder = { Text(stringResource(R.string.setm_mobile_dateFormat)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            form.weight,
            { form = form.copy(weight = it) },
            label = { Text(stringResource(R.string.setw_profile_weight)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            form.hrMax,
            { form = form.copy(hrMax = it.filter(Char::isDigit).take(3)) },
            label = { Text(stringResource(R.string.setw_settings_hrMax)) },
            supportingText = { Text(stringResource(R.string.setw_welcome_you_hrHelp)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth()
        )
        if (estimate != null && form.hrMax != estimate.toString()) {
            TextButton(onClick = { form = form.copy(hrMax = estimate.toString()) }) {
                Text(stringResource(R.string.setw_welcome_you_hrEstimate, estimate.toString()))
            }
        }
        Text(
            stringResource(R.string.setw_welcome_you_sports),
            style = MaterialTheme.typography.titleSmall,
            color = ZankupTheme.colors.fg
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Sport.entries.forEach { sport ->
                val on = sport in form.sports
                ZankupChip(label = stringResource(sportName(sport)), selected = on, onClick = {
                    form = form.copy(sports = if (on) form.sports - sport else form.sports + sport)
                })
            }
        }
        if (incomplete) Note(stringResource(R.string.setw_welcome_you_error), live = true)
        failure?.let { Note(failureText(it), live = true) }
    }
    Button(enabled = !saving, modifier = Modifier.fillMaxWidth(), onClick = {
        val you = WelcomeLogic.check(form, today)
        incomplete = you == null
        failure = null
        if (you != null) {
            saving = true
            scope.launch {
                failure = model.save(you)
                saving = false
                if (failure == null) onNext()
            }
        }
    }) { Text(stringResource(R.string.setw_welcome_next)) }
}

/** One of the choices of a step, closed until chosen. */
@Composable
private fun Choice(title: Int, note: Int, on: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    var open by rememberSaveable(title) { mutableStateOf(false) }
    MoreCard(null) {
        com.zankup.android.designsystem.components.ListRow(
            stringResource(title),
            subtitle = stringResource(note),
            onClick = { open = !open }
        )
        if (on) Badge(stringResource(R.string.setw_welcome_optional_on), good = true)
        if (open) content()
    }
}

/** The numbered steps of a choice. */
@Composable
private fun Steps(vararg steps: Int) {
    steps.forEachIndexed { i, text -> Note("${i + 1}. ${stringResource(text)}") }
}

@Composable
private fun Link(text: Int, url: String) {
    val links = LocalUriHandler.current
    // No browser at all: nothing to open, and nothing to break.
    TextButton(onClick = { runCatching { links.openUri(url) } }) { Text(stringResource(text)) }
}

@Composable
private fun Key(name: KeyStatus.Name, model: WelcomeModel) {
    val keys by model.service.keys.collectAsStateWithLifecycle()
    val key = keys.data?.firstOrNull { it.name == name } ?: return
    KeyEditor(key, { value, expires -> model.saveKey(name, value, expires) }) { model.deleteKey(name) }
}

/** The ways for activities to arrive, each with its instructions and links. */
@Composable
private fun Ways(garmin: Boolean, admin: Boolean, model: WelcomeModel, onImport: () -> Unit) {
    Note(stringResource(R.string.setw_welcome_activities_help))
    Choice(R.string.setw_welcome_garmin_title, R.string.setw_welcome_garmin_note, on = garmin) {
        Steps(
            R.string.setw_welcome_garmin_step1,
            R.string.setw_welcome_garmin_step2,
            R.string.setw_welcome_garmin_step3,
            R.string.setw_welcome_garmin_step4
        )
        Link(R.string.setw_welcome_garmin_open, GARMIN_KEYS)
        if (!admin) Note(stringResource(R.string.setm_keys_garminTerms))
        Key(KeyStatus.Name.GARMIN, model)
        if (garmin) BringGarmin(model)
    }
    Choice(R.string.setw_welcome_files_title, R.string.setw_welcome_files_note) {
        Note(stringResource(R.string.setw_welcome_files_garmin))
        Note(stringResource(R.string.setw_welcome_files_strava))
        Note(stringResource(R.string.setw_welcome_files_other))
        Button(onClick = onImport) { Text(stringResource(R.string.setw_import_choose)) }
    }
    Choice(R.string.setw_welcome_strava_title, R.string.setw_welcome_strava_note) {
        Steps(
            R.string.setw_welcome_strava_step1,
            R.string.setw_welcome_strava_step2,
            R.string.setw_welcome_strava_step3
        )
        Link(R.string.setw_welcome_strava_open, STRAVA_ACCOUNT)
        Button(onClick = onImport) { Text(stringResource(R.string.setw_import_choose)) }
    }
}

/** The same ways on their own, opened from Home's first steps (OS-810) once the Welcome is over. */
@Composable
fun ActivityWaysScreen(onBack: () -> Unit, onImport: () -> Unit, model: WelcomeModel = hiltViewModel()) {
    val scope = rememberCoroutineScope()
    val welcome by model.welcome.collectAsStateWithLifecycle()
    val me by model.me.state.collectAsStateWithLifecycle(initialValue = null)
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { scope.launch { model.refresh() } }
    Scaffold(
        containerColor = ZankupTheme.colors.page,
        topBar = { ZankupTopBar(stringResource(R.string.setw_welcome_step_activities), onBack = onBack) }
    ) { padding ->
        Column(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            val state = welcome.data
            when {
                state != null -> {
                    Ways(state.garmin, me?.data?.isAdmin == true, model, onImport)
                    if (WelcomeLogic.activitiesReady(state)) {
                        Note(stringResource(R.string.setw_welcome_activities_ready), live = true)
                    }
                }
                welcome.failure != null -> ErrorState(onRetry = { scope.launch { model.refresh() } })
                else -> Skeleton(Modifier.fillMaxWidth(), height = 240.dp)
            }
        }
    }
}

@Composable
private fun ActivitiesStep(
    ready: Boolean,
    garmin: Boolean,
    admin: Boolean,
    model: WelcomeModel,
    onImport: () -> Unit,
    onBack: () -> Unit,
    onNext: () -> Unit
) {
    Ways(garmin, admin, model, onImport)
    Note(
        stringResource(
            if (ready) R.string.setw_welcome_activities_ready else R.string.setw_welcome_activities_laterHelp
        ),
        live = true
    )
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedButton(onClick = onBack, modifier = Modifier.weight(1f)) {
            Text(stringResource(R.string.setw_welcome_back))
        }
        if (ready) {
            Button(onClick = onNext, modifier = Modifier.weight(1f)) {
                Text(stringResource(R.string.setw_welcome_next))
            }
        } else {
            OutlinedButton(onClick = onNext, modifier = Modifier.weight(1f)) {
                Text(stringResource(R.string.setw_welcome_activities_later))
            }
        }
    }
}

/** With the key saved: the whole history or just the latest, both in the background. */
@Composable
private fun BringGarmin(model: WelcomeModel) {
    val scope = rememberCoroutineScope()
    var started by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<ApiResult.Failure?>(null) }
    if (started) {
        Note(stringResource(R.string.setw_welcome_garmin_keepGoing), live = true)
        return
    }

    fun bring(history: Boolean) {
        busy = true
        scope.launch {
            failure = model.bring(history)
            started = failure == null
            busy = false
        }
    }
    Note(stringResource(R.string.setw_welcome_garmin_bring))
    Button(enabled = !busy, onClick = { bring(true) }, modifier = Modifier.fillMaxWidth()) {
        Text(stringResource(R.string.setw_welcome_garmin_all))
    }
    OutlinedButton(enabled = !busy, onClick = { bring(false) }, modifier = Modifier.fillMaxWidth()) {
        Text(stringResource(R.string.setw_welcome_garmin_recent))
    }
    failure?.let { Note(failureText(it), live = true) }
}

@Composable
private fun OptionalStep(model: WelcomeModel, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    val keys by model.service.keys.collectAsStateWithLifecycle()
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<ApiResult.Failure?>(null) }

    fun has(name: KeyStatus.Name) = keys.data.orEmpty().any { it.name == name && it.configured }
    Note(stringResource(R.string.setw_welcome_optional_help))
    Choice(R.string.setw_welcome_health_title, R.string.setw_welcome_health_note) {
        Note(stringResource(R.string.setw_welcome_health_connect))
        Note(stringResource(R.string.setw_welcome_health_garmin))
    }
    Choice(R.string.setw_coach_title, R.string.setw_welcome_coach_note, on = has(KeyStatus.Name.ANTHROPIC)) {
        Note(stringResource(R.string.setm_keys_anthropicHelp))
        Link(R.string.setw_welcome_coach_open, ANTHROPIC_KEYS)
        Key(KeyStatus.Name.ANTHROPIC, model)
    }
    Choice(R.string.setw_welcome_alerts_title, R.string.setw_welcome_alerts_note, on = has(KeyStatus.Name.RESEND)) {
        Note(stringResource(R.string.setw_instance_alertsOwnHelp))
        Link(R.string.setw_welcome_alerts_open, RESEND_KEYS)
        Key(KeyStatus.Name.RESEND, model)
    }
    failure?.let { Note(failureText(it), live = true) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedButton(onClick = onBack, modifier = Modifier.weight(1f)) {
            Text(stringResource(R.string.setw_welcome_back))
        }
        Button(enabled = !busy, modifier = Modifier.weight(1f), onClick = {
            busy = true
            scope.launch {
                failure = model.finish()
                busy = false
            }
        }) { Text(stringResource(R.string.setw_welcome_finish)) }
    }
}

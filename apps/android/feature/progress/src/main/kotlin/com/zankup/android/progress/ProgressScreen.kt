package com.zankup.android.progress

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zankup.android.designsystem.components.HidingBar
import com.zankup.android.designsystem.components.ZankupPullToRefresh
import com.zankup.android.designsystem.components.ZankupSheet
import com.zankup.android.designsystem.components.ZankupTopBar
import com.zankup.android.designsystem.theme.ZankupTheme
import com.zankup.android.progress.ui.BestsCard
import com.zankup.android.progress.ui.DataSourcesCard
import com.zankup.android.progress.ui.EffortCard
import com.zankup.android.progress.ui.FitnessCard
import com.zankup.android.progress.ui.GoalsCard
import com.zankup.android.progress.ui.MonthlyCard
import com.zankup.android.progress.ui.PredictionsCard
import com.zankup.android.progress.ui.SeriesAndLog
import com.zankup.android.progress.ui.SeriesMonth
import com.zankup.android.progress.ui.SkillsCard
import com.zankup.android.progress.ui.VolumeCard
import com.zankup.android.progress.ui.ZonesCard
import com.zankup.android.ui.SampleCard
import com.zankup.android.ui.SampleNeed
import com.zankup.android.ui.SampleSection

/**
 * The Progress tab (OS-1140), as Strava's: Volume first, then Series beside the Training log, Fitness,
 * Relative effort, race predictions, goals, training zones, skills, best times, monthly activities and
 * data sources. Each card opens its page through its callback; Series opens its month in a sheet, where
 * a day opens its activity. [listState] lets the tab bar scroll it back to the top.
 */
@Composable
fun ProgressScreen(
    onVolume: (String?) -> Unit,
    onTrainingLog: () -> Unit,
    onFitness: () -> Unit,
    onEffort: () -> Unit,
    onPredictions: () -> Unit,
    onGoals: () -> Unit,
    onZones: () -> Unit,
    onSkills: () -> Unit,
    onBests: (String?) -> Unit,
    onMonthly: () -> Unit,
    onSources: () -> Unit,
    onOpenActivity: (Long) -> Unit,
    onSample: (SampleNeed) -> Unit,
    modifier: Modifier = Modifier,
    listState: LazyListState = rememberLazyListState(),
    model: ProgressModel = hiltViewModel()
) {
    LaunchedEffect(Unit) { model.refresh() }
    var series by rememberSaveable { mutableStateOf(false) }
    val account by model.account.collectAsStateWithLifecycle()
    val refreshing by model.refreshing.collectAsStateWithLifecycle()
    val colors = ZankupTheme.colors
    Scaffold(
        modifier = modifier,
        containerColor = colors.page,
        // The tab bar already holds the navigation inset; keep the content's end gap like Home's.
        contentWindowInsets = WindowInsets(0),
        topBar = {
            HidingBar { ZankupTopBar(stringResource(R.string.progress_nav_progress), windowInsets = WindowInsets(0)) }
        }
    ) { padding ->
        val direction = LocalLayoutDirection.current
        val spacing = ZankupTheme.spacing
        val side = Modifier.padding(horizontal = spacing.gutter)
        // As Home and Activities: a pull from the top fetches every card again.
        ZankupPullToRefresh(
            refreshing = refreshing,
            onRefresh = model::pullRefresh,
            modifier = Modifier.fillMaxSize().padding(top = padding.calculateTopPadding())
        ) {
            LazyColumn(
                Modifier.fillMaxSize().testTag("progress"),
                state = listState,
                contentPadding = PaddingValues(
                    start = padding.calculateStartPadding(direction),
                    end = padding.calculateEndPadding(direction),
                    top = 0.dp,
                    bottom = padding.calculateBottomPadding() + spacing.l
                ),
                verticalArrangement = Arrangement.spacedBy(spacing.s)
            ) {
                val goals: @Composable () -> Unit = {
                    if (account?.goal == false) {
                        SampleCard(SampleSection.GOAL, onSample, side, account)
                    } else {
                        Padded(side) { GoalsCard(model, onGoals) }
                    }
                }
                if (account?.activities == false) {
                    items(
                        listOf(SampleSection.VOLUME, SampleSection.FITNESS, SampleSection.ESTIMATES),
                        key = { "sample-$it" }
                    ) { SampleCard(it, onSample, side, account) }
                    item("goals") { goals() }
                    return@LazyColumn
                }
                item("volume") { Padded(side) { VolumeCard(model, onVolume) } }
                item("series-log") {
                    Padded(side) { SeriesAndLog(model, onSeries = { series = true }, onLog = onTrainingLog) }
                }
                item("fitness") { Padded(side) { FitnessCard(model, onFitness) } }
                item("effort") { Padded(side) { EffortCard(model, onEffort) } }
                item("predictions") { Padded(side) { PredictionsCard(model, onPredictions) } }
                item("goals") { goals() }
                item("zones") { Padded(side) { ZonesCard(model, onZones) } }
                item("skills") { Padded(side) { SkillsCard(model, onSkills) } }
                item("bests") { Padded(side) { BestsCard(model) { onBests(null) } } }
                item("monthly") { Padded(side) { MonthlyCard(model, onMonthly) } }
                item("sources") { Padded(side) { DataSourcesCard(model, onSources) } }
            }
        }
    }
    if (series) {
        ZankupSheet(onDismiss = { series = false }) {
            SeriesMonth(model.queries, model.today) { id ->
                series = false
                onOpenActivity(id)
            }
        }
    }
}

@Composable
private fun Padded(modifier: Modifier, content: @Composable () -> Unit) {
    androidx.compose.foundation.layout.Box(modifier) { content() }
}

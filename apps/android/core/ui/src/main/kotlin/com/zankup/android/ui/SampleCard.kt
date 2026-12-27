package com.zankup.android.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.zankup.android.api.model.Welcome
import com.zankup.android.designsystem.components.ZankupCard
import com.zankup.android.designsystem.components.ZankupIcon
import com.zankup.android.designsystem.components.color
import com.zankup.android.designsystem.theme.ZankupTheme
import kotlin.math.roundToInt

/**
 * A section with nothing of its own yet (OS-809): what it will hold, a faded still picture with sample
 * data and "Enable now", the only thing that responds, which opens the steps to turn it on ([onStart]
 * takes the person there). The picture is drawn here from constants: it is not the real card, so it
 * cannot be tapped or read out and asks the API for nothing.
 */
@Composable
fun SampleCard(
    section: SampleSection,
    onStart: (SampleNeed) -> Unit,
    modifier: Modifier = Modifier,
    account: Welcome? = null
) {
    var open by rememberSaveable { mutableStateOf(false) }
    val colors = ZankupTheme.colors
    ZankupCard(modifier) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    stringResource(section.title),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.fg,
                    modifier = Modifier.weight(1f).semantics { heading() }
                )
                Text(
                    stringResource(R.string.sample_label),
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fg,
                    modifier = Modifier
                        .border(1.dp, colors.muted, CircleShape)
                        .padding(horizontal = 10.dp, vertical = 3.dp)
                )
            }
            Column(
                Modifier.fillMaxWidth().alpha(FADED).clearAndSetSemantics { },
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) { Picture(section) }
            Button(onClick = { open = true }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                Text(stringResource(R.string.sample_enable))
            }
        }
    }
    if (open) {
        StepsDialog(section.need, coming(section.need, account), onDismiss = { open = false }) {
            open = false
            onStart(section.need)
        }
    }
}

private const val FADED = 0.45f

/** Whether there is nothing to do but wait: an import is running or Garmin is connected. */
internal fun coming(need: SampleNeed, account: Welcome?): Boolean = when {
    account == null || need == SampleNeed.GOAL -> false
    need == SampleNeed.HEALTH -> account.garmin
    else -> account.garmin || account.importing
}

@Composable
private fun StepsDialog(need: SampleNeed, coming: Boolean, onDismiss: () -> Unit, onStart: () -> Unit) {
    val texts = need.texts
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(texts.title)) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                texts.steps.forEachIndexed { i, step -> Text("${i + 1}. ${stringResource(step)}") }
                if (coming) Text(stringResource(R.string.sample_coming), color = ZankupTheme.colors.muted)
            }
        },
        confirmButton = { TextButton(onClick = onStart) { Text(stringResource(texts.action)) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.sample_close)) } }
    )
}

private val SampleSection.title: Int
    get() = when (this) {
        SampleSection.WEEK -> R.string.sample_week
        SampleSection.ACTIVITIES -> R.string.sample_activities
        SampleSection.VOLUME -> R.string.sample_volume
        SampleSection.FITNESS -> R.string.sample_fitness
        SampleSection.ESTIMATES -> R.string.sample_estimates
        SampleSection.SLEEP -> R.string.sample_sleep
        SampleSection.HEART -> R.string.sample_heart
        SampleSection.GOAL -> R.string.sample_goal
    }

private class NeedTexts(val title: Int, val steps: List<Int>, val action: Int)

private val SampleNeed.texts: NeedTexts
    get() = when (this) {
        SampleNeed.ACTIVITIES -> NeedTexts(
            R.string.sample_activities_title,
            listOf(
                R.string.sample_activities_step1,
                R.string.sample_activities_step2,
                R.string.sample_activities_step3
            ),
            R.string.sample_activities_action
        )
        SampleNeed.EFFORTS -> NeedTexts(
            R.string.sample_efforts_title,
            listOf(R.string.sample_efforts_step1, R.string.sample_efforts_step2, R.string.sample_efforts_step3),
            R.string.sample_efforts_action
        )
        SampleNeed.HEALTH -> NeedTexts(
            R.string.sample_health_title,
            listOf(R.string.sample_health_step1, R.string.sample_health_step2, R.string.sample_health_step3),
            R.string.sample_health_action
        )
        SampleNeed.GOAL -> NeedTexts(
            R.string.sample_goal_title,
            listOf(R.string.sample_goal_step1, R.string.sample_goal_step2, R.string.sample_goal_step3),
            R.string.sample_goal_action
        )
    }

// --- the pictures ---

@Composable
private fun Picture(section: SampleSection) {
    val colors = ZankupTheme.colors
    when (section) {
        SampleSection.WEEK -> WeekPicture()
        SampleSection.ACTIVITIES -> SampleData.workouts.forEach { WorkoutRow(it) }
        SampleSection.VOLUME -> Bars(SampleData.volume.map { it to colors.sport.run })
        SampleSection.FITNESS -> {
            Lines(listOf(SampleData.fitness to colors.fitness, SampleData.fatigue to colors.fatigue))
            Key(R.string.sample_key_fitness to colors.fitness, R.string.sample_key_fatigue to colors.fatigue)
        }
        SampleSection.ESTIMATES -> Row(Modifier.fillMaxWidth(), Arrangement.SpaceEvenly) {
            Gauge((SampleData.VO2 - 30) / 40f, colors.sport.run, SampleData.VO2.toString(), R.string.sample_vo2)
            Gauge(0.55f, colors.sport.ride, "${SampleData.FTP} W", R.string.sample_ftp)
        }
        SampleSection.SLEEP -> SleepPicture()
        SampleSection.HEART -> {
            Figures(
                R.string.sample_hrv to "${SampleData.hrv.last().roundToInt()} ms",
                R.string.sample_readiness to SampleData.readiness.last().roundToInt().toString()
            )
            Lines(listOf(SampleData.hrv to colors.hrv, SampleData.readiness to colors.fitness))
            Key(R.string.sample_hrv to colors.hrv, R.string.sample_readiness to colors.fitness)
        }
        SampleSection.GOAL -> GoalPicture()
    }
}

@Composable
private fun WeekPicture() {
    val formats = LocalFormats.current
    val workouts = SampleData.workouts
    Figures(
        R.string.sample_week_count to workouts.size.toString(),
        R.string.sample_distance to formats.distance(workouts.sumOf { it.distanceM }),
        R.string.sample_time to formats.hoursMinutes(workouts.sumOf { it.movingS })
    )
    Bars(SampleData.week.map { (minutes, sport) -> minutes to sport.family.color })
}

@Composable
private fun WorkoutRow(workout: SampleData.Workout) {
    val formats = LocalFormats.current
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        ZankupIcon(workout.sport.family.icon, contentDescription = null, tint = workout.sport.family.color)
        Column(Modifier.weight(1f)) {
            Small(stringResource(sportName(workout.sport)))
            Value(formats.distance(workout.distanceM))
        }
        Small(formats.hoursMinutes(workout.movingS))
    }
}

@Composable
private fun SleepPicture() {
    val sleep = ZankupTheme.colors.sleep
    val rows = listOf(
        Triple(SampleData.Stage.AWAKE, R.string.sample_awake, sleep.awake),
        Triple(SampleData.Stage.REM, R.string.sample_rem, sleep.rem),
        Triple(SampleData.Stage.LIGHT, R.string.sample_light, sleep.light),
        Triple(SampleData.Stage.DEEP, R.string.sample_deep, sleep.deep)
    )
    Figures(
        R.string.sample_asleep to LocalFormats.current.hoursMinutes(SampleData.asleepMinutes * 60.0)
    )
    Canvas(Modifier.fillMaxWidth().height(96.dp)) {
        val lane = size.height / rows.size
        SampleData.lanes.forEach { part ->
            val row = rows.indexOfFirst { it.first == part.stage }
            drawRoundRect(
                rows[row].third,
                topLeft = Offset(part.from * size.width, row * lane + lane * 0.15f),
                size = Size((part.to - part.from) * size.width, lane * 0.7f),
                cornerRadius = CornerRadius(2.dp.toPx())
            )
        }
    }
    Key(*rows.map { it.second to it.third }.toTypedArray())
}

@Composable
private fun GoalPicture() {
    val formats = LocalFormats.current
    val share = SampleData.GOAL_SO_FAR_M / SampleData.GOAL_M
    Row(horizontalArrangement = Arrangement.spacedBy(20.dp), verticalAlignment = Alignment.CenterVertically) {
        Ring(share.toFloat(), ZankupTheme.colors.accent, "${(share * 100).roundToInt()} %")
        Column {
            Small("${stringResource(R.string.sample_month)} · ${stringResource(sportName(SampleData.week[0].second))}")
            Value("${formats.distance(SampleData.GOAL_SO_FAR_M)} / ${formats.distance(SampleData.GOAL_M)}")
        }
    }
}

@Composable
private fun Bars(values: List<Pair<Float, Color>>) {
    val line = ZankupTheme.colors.line
    Canvas(Modifier.fillMaxWidth().height(96.dp)) {
        val max = values.maxOf { it.first }
        val slot = size.width / values.size
        values.forEachIndexed { i, (value, color) ->
            val height = (value / max * size.height).coerceAtLeast(2.dp.toPx())
            drawRoundRect(
                if (value == 0f) line else color,
                topLeft = Offset(i * slot + slot * 0.18f, size.height - height),
                size = Size(slot * 0.64f, height),
                cornerRadius = CornerRadius(3.dp.toPx())
            )
        }
    }
}

@Composable
private fun Lines(lines: List<Pair<List<Float>, Color>>) {
    Canvas(Modifier.fillMaxWidth().height(96.dp)) {
        val all = lines.flatMap { it.first }
        val min = all.min()
        val range = all.max() - min
        val inset = 3.dp.toPx()
        lines.forEach { (values, color) ->
            val path = Path()
            values.forEachIndexed { i, value ->
                val x = i * size.width / (values.size - 1)
                val y = size.height - inset - (value - min) / range * (size.height - 2 * inset)
                if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            drawPath(path, color, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

@Composable
private fun Gauge(share: Float, color: Color, value: String, label: Int) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Ring(share, color, value)
        Small(stringResource(label))
    }
}

@Composable
private fun Ring(share: Float, color: Color, value: String) {
    val track = ZankupTheme.colors.line
    Box(Modifier.size(100.dp), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize().padding(5.dp)) {
            val stroke = Stroke(9.dp.toPx(), cap = StrokeCap.Round)
            drawCircle(track, radius = size.minDimension / 2, style = stroke)
            drawArc(color, startAngle = -90f, sweepAngle = 360f * share, useCenter = false, style = stroke)
        }
        Value(value)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Key(vararg items: Pair<Int, Color>) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        items.forEach { (label, color) ->
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(Modifier.size(10.dp).background(color, MaterialTheme.shapes.extraSmall))
                Small(stringResource(label))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Figures(vararg items: Pair<Int, String>) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
        items.forEach { (label, value) ->
            Column {
                Small(stringResource(label))
                Value(value)
            }
        }
    }
}

@Composable
private fun Small(text: String) = Text(text, style = MaterialTheme.typography.bodySmall, color = ZankupTheme.colors.fg)

@Composable
private fun Value(text: String) = Text(
    text,
    style = MaterialTheme.typography.titleMedium,
    fontWeight = FontWeight.Bold,
    color = ZankupTheme.colors.fg
)

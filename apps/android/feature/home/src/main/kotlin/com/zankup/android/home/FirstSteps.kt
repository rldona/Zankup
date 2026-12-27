package com.zankup.android.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.zankup.android.api.model.Welcome
import com.zankup.android.designsystem.components.ListRow
import com.zankup.android.designsystem.components.ZIcon
import com.zankup.android.designsystem.components.ZankupCard
import com.zankup.android.designsystem.theme.ZankupTheme

/** Where a first step is done. */
enum class FirstStepPlace { PROFILE, HEART, ACTIVITIES, HEALTH, GOALS }

enum class FirstStepKey { YOU, ACTIVITY, HEALTH, GOAL }

/** One of Home's first steps; [coming]: nothing to do but wait for the import or Garmin. */
data class FirstStep(
    val key: FirstStepKey,
    val done: Boolean,
    val optional: Boolean,
    val coming: Boolean,
    val place: FirstStepPlace
)

/**
 * What a new account still has to do (OS-810), as packages/core's `firstSteps`: null once the person's
 * details and one activity are here. Neither the name nor the sports are asked of an older account.
 */
fun firstSteps(state: Welcome): List<FirstStep>? {
    val profile = Welcome.Missing.BIRTH_DATE in state.missing || Welcome.Missing.WEIGHT_KG in state.missing
    val you = !profile && Welcome.Missing.HR_MAX !in state.missing
    if (you && state.activities) return null
    val details = if (profile) FirstStepPlace.PROFILE else FirstStepPlace.HEART
    val coming = state.importing || state.garmin
    return listOf(
        FirstStep(FirstStepKey.YOU, you, optional = false, coming = false, details),
        FirstStep(FirstStepKey.ACTIVITY, state.activities, optional = false, coming, FirstStepPlace.ACTIVITIES),
        FirstStep(FirstStepKey.HEALTH, state.health == true, optional = true, state.garmin, FirstStepPlace.HEALTH),
        FirstStep(FirstStepKey.GOAL, state.goal == true, optional = true, coming = false, FirstStepPlace.GOALS)
    )
}

/** The card at the top of Home: each step ticks itself off as it happens. */
@Composable
internal fun FirstStepsSection(
    steps: List<FirstStep>,
    onStep: (FirstStepPlace) -> Unit,
    modifier: Modifier = Modifier
) {
    ZankupCard(modifier) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                stringResource(R.string.home_first_title),
                style = MaterialTheme.typography.titleMedium,
                color = ZankupTheme.colors.fg,
                modifier = Modifier.semantics { heading() }
            )
            Text(
                stringResource(R.string.home_first_count, steps.count { it.done }, steps.size),
                style = MaterialTheme.typography.bodyMedium,
                color = ZankupTheme.colors.muted
            )
        }
        steps.forEach { step ->
            val value = when {
                step.done -> R.string.home_first_done
                step.optional -> R.string.home_first_optional
                else -> null
            }
            ListRow(
                stringResource(step.key.title),
                subtitle = when {
                    step.done -> null
                    step.coming -> stringResource(R.string.home_first_coming)
                    else -> stringResource(step.key.note)
                },
                icon = if (step.done) ZIcon.Check else step.key.icon,
                value = value?.let { stringResource(it) },
                onClick = if (step.done) null else ({ onStep(step.place) })
            )
        }
        Text(
            stringResource(R.string.home_first_help),
            style = MaterialTheme.typography.bodySmall,
            color = ZankupTheme.colors.muted,
            modifier = Modifier.padding(top = 8.dp)
        )
    }
}

private val FirstStepKey.title: Int
    get() = when (this) {
        FirstStepKey.YOU -> R.string.home_first_you
        FirstStepKey.ACTIVITY -> R.string.home_first_activity
        FirstStepKey.HEALTH -> R.string.home_first_health
        FirstStepKey.GOAL -> R.string.home_first_goal
    }

private val FirstStepKey.note: Int
    get() = when (this) {
        FirstStepKey.YOU -> R.string.home_first_you_note
        FirstStepKey.ACTIVITY -> R.string.home_first_activity_note
        FirstStepKey.HEALTH -> R.string.home_first_health_note
        FirstStepKey.GOAL -> R.string.home_first_goal_note
    }

private val FirstStepKey.icon: ZIcon
    get() = when (this) {
        FirstStepKey.YOU -> ZIcon.You
        FirstStepKey.ACTIVITY -> ZIcon.Run
        FirstStepKey.HEALTH -> ZIcon.Health
        FirstStepKey.GOAL -> ZIcon.Goal
    }

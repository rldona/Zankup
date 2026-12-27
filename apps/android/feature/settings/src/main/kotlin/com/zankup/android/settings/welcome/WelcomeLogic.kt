package com.zankup.android.settings.welcome

import com.zankup.android.api.model.Welcome
import com.zankup.android.domain.Sport
import com.zankup.android.settings.more.MoreLogic
import java.time.LocalDate
import java.time.Period
import kotlin.math.roundToInt

/** What the Welcome's first step asks for, as typed. */
internal data class YouForm(
    val name: String = "",
    /** DD/MM/YYYY. */
    val birth: String = "",
    val weight: String = "",
    val hrMax: String = "",
    val sports: Set<Sport> = emptySet()
)

/** The same, checked and in the API's terms. */
internal data class You(
    val name: String,
    val birthDate: String,
    val weightKg: Double,
    val hrMax: Int,
    val sports: List<Sport>
)

internal enum class WelcomeStep { YOU, ACTIVITIES, OPTIONAL }

/** Pure helpers of the Welcome (OS-808), as packages/core's `domain/welcome.ts`. */
internal object WelcomeLogic {
    /** Everything is required: null while something is missing or not believable. */
    fun check(form: YouForm, today: LocalDate): You? {
        val name = form.name.trim().ifEmpty { return null }
        val birth = MoreLogic.fromDayMonthYear(form.birth) ?: return null
        if (LocalDate.parse(birth) !in LocalDate.of(1900, 1, 1)..today) return null
        val weight = form.weight.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it in 20.0..300.0 } ?: return null
        val hrMax = form.hrMax.trim().toIntOrNull()?.takeIf { it in 100..240 } ?: return null
        if (form.sports.isEmpty()) return null
        return You(name, birth, weight, hrMax, Sport.entries.filter { it in form.sports })
    }

    /** A max heart rate to start with: 208 − 0.7 × age (Tanaka et al., 2001). Null without a believable age. */
    fun estimatedMaxHr(birth: String, today: LocalDate): Int? {
        val born = MoreLogic.fromDayMonthYear(birth)?.let(LocalDate::parse) ?: return null
        val age = Period.between(born, today).years
        return if (age in 10..100) (208 - 0.7 * age).roundToInt() else null
    }

    fun activitiesReady(state: Welcome): Boolean = state.activities || state.importing || state.garmin

    /** Where it opens: the first step with something required left, else the optional one. */
    fun step(state: Welcome): WelcomeStep = when {
        state.missing.isNotEmpty() -> WelcomeStep.YOU
        activitiesReady(state) -> WelcomeStep.OPTIONAL
        else -> WelcomeStep.ACTIVITIES
    }
}

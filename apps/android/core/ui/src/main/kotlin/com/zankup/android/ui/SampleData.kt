package com.zankup.android.ui

import com.zankup.android.domain.Sport

/** The sections that show sample data until they have their own (OS-809), and what turns each one on. */
enum class SampleSection(val need: SampleNeed) {
    WEEK(SampleNeed.ACTIVITIES),
    ACTIVITIES(SampleNeed.ACTIVITIES),
    VOLUME(SampleNeed.ACTIVITIES),
    FITNESS(SampleNeed.ACTIVITIES),
    ESTIMATES(SampleNeed.EFFORTS),
    SLEEP(SampleNeed.HEALTH),
    HEART(SampleNeed.HEALTH),
    GOAL(SampleNeed.GOAL)
}

/** What a section needs: its dialog's steps and where they lead. */
enum class SampleNeed { ACTIVITIES, EFFORTS, HEALTH, GOAL }

/** Made up, the same as the web's (packages/core, domain/samples.ts), and only for drawing still pictures. */
internal object SampleData {
    data class Workout(val sport: Sport, val distanceM: Double, val movingS: Double)

    enum class Stage { AWAKE, REM, LIGHT, DEEP }

    data class Lane(val stage: Stage, val from: Float, val to: Float)

    /** Minutes from Monday to Sunday: a run, a ride and a longer run. */
    val week = listOf(
        0f to Sport.RUN,
        45f to Sport.RUN,
        0f to Sport.RUN,
        95f to Sport.RIDE,
        0f to Sport.RUN,
        0f to Sport.RUN,
        70f to Sport.RUN
    )
    val workouts = listOf(
        Workout(Sport.RUN, 12_400.0, 4200.0),
        Workout(Sport.RIDE, 41_800.0, 5700.0),
        Workout(Sport.RUN, 8_200.0, 2700.0)
    )
    val volume = listOf(14f, 18f, 21f, 12f, 22f, 25f, 28f, 16f, 27f, 31f, 33f, 21f)
    val fitness = listOf(22f, 24f, 25f, 28f, 30f, 29f, 33f, 36f, 38f, 37f, 41f, 44f)
    val fatigue = listOf(28f, 34f, 25f, 40f, 44f, 27f, 46f, 52f, 41f, 33f, 55f, 48f)
    const val VO2 = 47
    const val FTP = 218
    val hrv = listOf(52f, 55f, 49f, 58f, 61f, 57f, 54f, 63f, 60f, 66f, 62f, 59f, 64f, 68f)
    val readiness = listOf(61f, 66f, 55f, 70f, 74f, 69f, 63f, 78f, 72f, 81f, 75f, 70f, 77f, 84f)
    const val GOAL_M = 100_000.0
    const val GOAL_SO_FAR_M = 52_000.0

    /** The night's stages in order, in minutes. */
    private val night = listOf(
        Stage.LIGHT to 25,
        Stage.DEEP to 50,
        Stage.LIGHT to 40,
        Stage.REM to 20,
        Stage.LIGHT to 45,
        Stage.DEEP to 35,
        Stage.AWAKE to 10,
        Stage.LIGHT to 60,
        Stage.REM to 35,
        Stage.LIGHT to 50,
        Stage.AWAKE to 5,
        Stage.LIGHT to 35,
        Stage.REM to 45
    )

    val asleepMinutes = night.sumOf { (stage, minutes) -> if (stage == Stage.AWAKE) 0 else minutes }

    /** Where each stage starts and ends, from 0 to 1. */
    val lanes: List<Lane> = run {
        val total = night.sumOf { it.second }.toFloat()
        var at = 0
        night.map { (stage, minutes) ->
            val from = at / total
            at += minutes
            Lane(stage, from, at / total)
        }
    }
}

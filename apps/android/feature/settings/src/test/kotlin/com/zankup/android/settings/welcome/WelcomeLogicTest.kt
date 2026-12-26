package com.zankup.android.settings.welcome

import com.zankup.android.api.model.Welcome
import com.zankup.android.domain.Sport
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WelcomeLogicTest {
    private val today = LocalDate.of(2026, 12, 26)
    private val form = YouForm(" Ana ", "26/12/1986", "68,5", "184", setOf(Sport.RIDE, Sport.RUN))
    private val nothing = Welcome(false, emptyList(), activities = false, importing = false, garmin = false)

    @Test
    fun `the form goes to the API in its terms`() {
        assertEquals(
            You("Ana", "1986-12-26", 68.5, 184, listOf(Sport.RUN, Sport.RIDE)),
            WelcomeLogic.check(form, today)
        )
    }

    @Test
    fun `everything is required and believable`() {
        listOf(
            form.copy(name = " "),
            form.copy(birth = "31/02/1986"),
            form.copy(birth = "27/12/2026"),
            form.copy(birth = "01/01/1899"),
            form.copy(weight = "7"),
            form.copy(hrMax = "90"),
            form.copy(hrMax = ""),
            form.copy(sports = emptySet())
        ).forEach { assertNull(it.toString(), WelcomeLogic.check(it, today)) }
    }

    @Test
    fun `the max heart rate can be estimated from the age`() {
        assertEquals(180, WelcomeLogic.estimatedMaxHr("26/12/1986", today))
        assertNull(WelcomeLogic.estimatedMaxHr("26/12", today))
        assertNull(WelcomeLogic.estimatedMaxHr("01/01/2025", today))
    }

    @Test
    fun `it opens at the first step with something left`() {
        assertEquals(WelcomeStep.YOU, WelcomeLogic.step(nothing.copy(missing = listOf(Welcome.Missing.HR_MAX))))
        assertEquals(WelcomeStep.ACTIVITIES, WelcomeLogic.step(nothing))
        assertEquals(WelcomeStep.OPTIONAL, WelcomeLogic.step(nothing.copy(garmin = true)))
        assertEquals(WelcomeStep.OPTIONAL, WelcomeLogic.step(nothing.copy(importing = true)))
    }
}

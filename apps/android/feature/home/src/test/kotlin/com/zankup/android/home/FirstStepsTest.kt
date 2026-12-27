package com.zankup.android.home

import com.zankup.android.api.model.Welcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FirstStepsTest {
    private val nothing = Welcome(true, emptyList(), activities = false, importing = false, garmin = false)

    private fun done(state: Welcome) = firstSteps(state)?.map { it.done }

    @Test
    fun `they go once the details and an activity are here`() {
        assertEquals(listOf(true, false, false, false), done(nothing))
        assertEquals(listOf(true, false, true, true), done(nothing.copy(health = true, goal = true)))
        assertNull(firstSteps(nothing.copy(activities = true)))
        val noHrMax = nothing.copy(activities = true, missing = listOf(Welcome.Missing.HR_MAX))
        assertEquals(listOf(false, true, false, false), done(noHrMax))
    }

    @Test
    fun `an older account is not asked for its name or sports`() {
        val missing = listOf(Welcome.Missing.DISPLAY_NAME, Welcome.Missing.SPORTS)
        assertNull(firstSteps(nothing.copy(activities = true, missing = missing)))
    }

    @Test
    fun `each says where it is done and whether it is on its way`() {
        val weight = nothing.copy(missing = listOf(Welcome.Missing.WEIGHT_KG, Welcome.Missing.HR_MAX))
        assertEquals(FirstStepPlace.PROFILE, firstSteps(weight)!!.first().place)
        val hrMax = nothing.copy(missing = listOf(Welcome.Missing.HR_MAX))
        assertEquals(FirstStepPlace.HEART, firstSteps(hrMax)!!.first().place)
        assertEquals(listOf(false, true, true, false), firstSteps(nothing.copy(garmin = true))!!.map { it.coming })
        assertEquals(listOf(false, true, false, false), firstSteps(nothing.copy(importing = true))!!.map { it.coming })
    }
}

package com.zankup.android.ui

import com.zankup.android.api.model.Welcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SampleDataTest {
    private fun account(garmin: Boolean = false, importing: Boolean = false) = Welcome(
        done = true,
        missing = emptyList(),
        activities = false,
        importing = importing,
        garmin = garmin
    )

    @Test
    fun `the sample night has no gaps`() {
        val lanes = SampleData.lanes
        assertEquals(0f, lanes.first().from)
        assertEquals(1f, lanes.last().to)
        lanes.zipWithNext { a, b -> assertEquals(a.to, b.from) }
        assertEquals(440, SampleData.asleepMinutes)
    }

    @Test
    fun `something on its way is said only where it helps`() {
        assertFalse(coming(SampleNeed.ACTIVITIES, null))
        assertFalse(coming(SampleNeed.ACTIVITIES, account()))
        assertTrue(coming(SampleNeed.ACTIVITIES, account(importing = true)))
        assertFalse(coming(SampleNeed.HEALTH, account(importing = true)))
        assertTrue(coming(SampleNeed.HEALTH, account(garmin = true)))
        assertFalse(coming(SampleNeed.GOAL, account(garmin = true)))
    }
}

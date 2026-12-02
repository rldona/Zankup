package com.zankup.android.shell

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BarScrollTest {
    @Test
    fun hidesGoingDownTheListAndShowsGoingBack() {
        val bar = BarScroll(slop = 16f)
        assertNull(bar.scrolled(-10f))
        assertEquals(false, bar.scrolled(-10f))
        assertNull(bar.scrolled(10f))
        assertEquals(true, bar.scrolled(10f))
    }

    @Test
    fun aChangeOfDirectionStartsOver() {
        val bar = BarScroll(slop = 16f)
        assertNull(bar.scrolled(-12f))
        assertNull(bar.scrolled(12f))
        assertNull(bar.scrolled(0f))
        assertNull(bar.scrolled(-12f))
    }
}

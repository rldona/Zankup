package com.zankup.android.shell

import kotlin.math.abs
import kotlin.math.sign

/**
 * Whether the tab bar shows, from how the tab's content scrolls: swiping up (going down the list) hides
 * it, swiping down brings it back. [slop] is how far, in pixels, one direction has to go before the bar
 * moves, so a trembling finger does not make it flicker.
 */
class BarScroll(private val slop: Float) {
    private var travelled = 0f

    /** [dy] as nested scroll reports it, negative with the finger going up. Null: leave the bar as it is. */
    fun scrolled(dy: Float): Boolean? {
        if (dy == 0f) return null
        if (dy.sign != travelled.sign) travelled = 0f
        travelled += dy
        return if (abs(travelled) < slop) null else travelled > 0
    }
}

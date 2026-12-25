package com.zankup.android.home

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import com.zankup.android.api.model.ActivitySummary
import com.zankup.android.designsystem.theme.ZankupTheme
import java.time.LocalDate
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Which of the day's activities the slider shows when they change. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp")
class LastDaySectionTest {
    @get:Rule
    val rule = createComposeRule()

    private val restoration by lazy { StateRestorationTester(rule) }
    private val today = LocalDate.of(2026, 11, 18)
    private val morning = activity(1, "Morning")
    private val noon = activity(2, "Noon")
    private val evening = activity(3, "Evening")
    private var activities by mutableStateOf(emptyList<ActivitySummary>())

    private fun activity(id: Int, name: String) = ActivitySummary(
        id = id,
        name = name,
        sport = "run",
        subSport = null,
        source = "garmin",
        startUtc = "2026-11-18T0$id:00:00Z",
        timezone = null,
        durationS = 1800.0,
        movingS = 1700.0,
        distanceM = 5000.0,
        ascentM = null,
        avgHr = null,
        avgPower = null,
        hasGps = false,
        route = null
    )

    private fun show(vararg first: ActivitySummary) {
        activities = first.toList()
        restoration.setContent { ZankupTheme { LastDaySection(LastDay(today, activities), today, {}, {}) } }
    }

    private fun update(vararg next: ActivitySummary) {
        rule.runOnIdle { activities = next.toList() }
        rule.waitForIdle()
    }

    /** Its name whole on screen: the edge of the card beside it may peek in. */
    private fun assertShown(name: String) {
        val screen = rule.onRoot().getUnclippedBoundsInRoot()
        val card = rule.onNodeWithText(name).getUnclippedBoundsInRoot()
        assertTrue("$name at ${card.left}", card.left >= screen.left && card.left < screen.right / 2)
    }

    @Test
    fun aNewActivityIsShownAsItArrives() {
        show(morning)
        update(noon, morning)
        assertShown("Noon")
    }

    @Test
    fun anEarlierActivityThatArrivesLateIsShownToo() {
        show(evening)
        update(evening, morning)
        assertShown("Morning")
    }

    @Test
    fun theCardSwipedToStaysOnARefreshAndOnComingBack() {
        show(noon, morning)
        rule.onNodeWithText("Noon").performTouchInput { swipeLeft() }
        assertShown("Morning")
        update(noon.copy(name = "Lunch"), morning)
        assertShown("Morning")
        restoration.emulateSavedInstanceStateRestore()
        assertShown("Morning")
    }
}

package com.zankup.android.home

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.zankup.android.designsystem.theme.ZankupTheme
import com.zankup.android.ui.SampleCard
import com.zankup.android.ui.SampleNeed
import com.zankup.android.ui.SampleSection
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The samples a new account sees (OS-809): still pictures, and one button that says what to do. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp")
class SamplesTest {
    @get:Rule
    val rule = createComposeRule()

    @Test
    fun onlyEnableNowRespondsAndItLeadsToTheSteps() {
        var started: SampleNeed? = null
        rule.setContent { ZankupTheme { SampleCard(SampleSection.SLEEP, { started = it }) } }
        rule.onNodeWithText("Here you'll see your sleep").assertExists()
        rule.onNodeWithText("Example").assertExists()
        // The picture is not read out, nor can anything in it be tapped.
        rule.onNodeWithText("Asleep").assertDoesNotExist()
        rule.onAllNodes(hasClickAction()).assertCountEquals(1)

        rule.onNodeWithText("Enable now").performClick()
        rule.onNodeWithText("Connect your health data").assertExists()
        rule.onNodeWithText("Open health settings").performClick()
        assertEquals(SampleNeed.HEALTH, started)
        rule.onAllNodesWithText("Connect your health data").assertCountEquals(0)
    }
}

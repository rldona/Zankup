package com.zankup.android.designsystem.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.zankup.android.designsystem.theme.ZankupTheme

/** Whether a tab's bars show: the shell turns it off while the tab is scrolled down its list. */
val LocalBarsShown = compositionLocalOf { true }

/**
 * A tab's top bar that slides up out of the way, leaving the status bar's strip. [content] must not add
 * the status bar's inset itself.
 */
@Composable
fun HidingBar(
    modifier: Modifier = Modifier,
    shown: Boolean = LocalBarsShown.current,
    color: Color = ZankupTheme.colors.surface,
    content: @Composable () -> Unit
) {
    Column(modifier.fillMaxWidth().background(color).statusBarsPadding()) {
        // Anchored by its bottom edge, so the whole bar travels up rather than being wiped away in place.
        AnimatedVisibility(
            shown,
            enter = expandVertically(expandFrom = Alignment.Bottom),
            exit = shrinkVertically(shrinkTowards = Alignment.Bottom)
        ) {
            content()
        }
    }
}

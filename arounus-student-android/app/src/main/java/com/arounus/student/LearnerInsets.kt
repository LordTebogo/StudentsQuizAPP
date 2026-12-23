package com.arounus.student

import android.os.Build
import android.view.View
import android.view.Window
import android.view.WindowInsets

internal fun applyLearnerInsets(window: Window, root: View) {
    if (Build.VERSION.SDK_INT < 30) return
    window.setDecorFitsSystemWindows(false)
    val left = root.paddingLeft
    val top = root.paddingTop
    val right = root.paddingRight
    val bottom = root.paddingBottom
    root.setOnApplyWindowInsetsListener { view, insets ->
        val system = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
        val keyboard = insets.getInsets(WindowInsets.Type.ime())
        view.setPadding(left + system.left, top + system.top, right + system.right,
            bottom + maxOf(system.bottom, keyboard.bottom))
        insets
    }
    root.requestApplyInsets()
}

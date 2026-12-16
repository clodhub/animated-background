package com.clodhub.background

import android.animation.ValueAnimator
import android.graphics.Paint
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.clodhub.theme.ThemeTokens

data class BackgroundScene(val back: ImageBitmap? = null, val front: ImageBitmap? = null, val anchor: Double = 0.5,
                           val fronts: List<SceneFront> = emptyList(), val glyphs: String = "") {
    init { require(anchor.isFinite() && anchor in 0.0..1.0 && glyphs.codePointCount(0, glyphs.length) <= 8) }
}

private data class BackgroundLayer(val tokens: ThemeTokens, val scene: BackgroundScene, val time: Double)
private fun backgroundNow(): Double = System.nanoTime().toDouble() / 1_000_000_000

@Composable
fun AnimatedBackground(tokens: ThemeTokens, scene: BackgroundScene = BackgroundScene(), figures: Boolean = true,
                       running: Boolean = true, settings: BackgroundSettings = BackgroundSettings.installed(),
                       modifier: Modifier = Modifier) {
    val style = remember(settings) { BackgroundMath.style(settings) }
    val owner = LocalLifecycleOwner.current
    val view = LocalView.current
    val clock = remember { BackgroundClock() }
    var started by remember(owner) { mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) }
    var enabled by remember { mutableStateOf(ValueAnimator.areAnimatorsEnabled()) }
    var visible by remember { mutableStateOf(false) }
    var time by remember { mutableDoubleStateOf(0.0) }
    var displayed by remember { mutableStateOf(BackgroundLayer(tokens, scene, 0.0)) }
    var previous by remember { mutableStateOf<BackgroundLayer?>(null) }
    var changedAt by remember { mutableDoubleStateOf(0.0) }
    val active = running && started && enabled && visible
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, _ ->
            started = owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
            if (started) enabled = ValueAnimator.areAnimatorsEnabled()
            if (!started) clock.setRunning(false, backgroundNow())
        }
        owner.lifecycle.addObserver(observer)
        onDispose {
            owner.lifecycle.removeObserver(observer)
            clock.setRunning(false, backgroundNow())
        }
    }
    LaunchedEffect(active) {
        clock.setRunning(active, backgroundNow())
        time = clock.time(backgroundNow())
        if (!active) previous = null
        try {
            while (active) withFrameNanos {
                time = clock.time(backgroundNow())
                val duration = displayed.tokens.motion.duration.long / 1000
                if (time - changedAt >= duration) previous = null
            }
        } finally {
            clock.setRunning(false, backgroundNow())
        }
    }
    LaunchedEffect(tokens, scene) {
        val current = clock.time(backgroundNow())
        previous = if (active) displayed.copy(time = current) else null
        displayed = BackgroundLayer(tokens, scene, current)
        changedAt = current
    }
    Canvas(modifier.fillMaxSize().onGloballyPositioned { coordinates ->
        visible = coordinates.isAttached && coordinates.boundsInWindow().overlaps(
            Rect(0f, 0f, view.rootView.width.toFloat(), view.rootView.height.toFloat()))
    }) {
        val old = previous
        if (old != null && active) {
            drawBackground(old, style, figures)
            val duration = displayed.tokens.motion.duration.long / 1000
            val progress = if (duration <= 0) 1f else ((time - changedAt) / duration).toFloat().coerceIn(0f, 1f)
            val points = displayed.tokens.motion.easing.standard
            val fraction = CubicBezierEasing(points[0].toFloat(), points[1].toFloat(),
                points[2].toFloat(), points[3].toFloat()).transform(progress)
            drawIntoCanvas { canvas ->
                canvas.saveLayer(Rect(Offset.Zero, size), androidx.compose.ui.graphics.Paint().apply { alpha = fraction })
                drawBackground(displayed.copy(time = time), style, figures)
                canvas.restore()
            }
        } else {
            drawBackground(displayed.copy(time = time), style, figures)
        }
    }
}

private fun DrawScope.drawBackground(layer: BackgroundLayer, style: BackgroundStyle, figures: Boolean) {
    val colours = BackgroundMath.colours(layer.tokens)
    val scene = layer.scene
    val time = layer.time
    drawRect(Color(colours.fill))
    scene.back?.let { image ->
        val scale = maxOf(size.width / image.width, size.height / image.height)
        val w = image.width * scale
        val h = image.height * scale
        drawImage(image, dstOffset = IntOffset(((size.width - w) / 2).toInt(), ((size.height - h) * scene.anchor).toInt()),
            dstSize = IntSize(w.toInt(), h.toInt()))
    }
    val light = BackgroundMath.flicker(style, time)
    val glyphs = scene.glyphs.codePoints().toArray().map { String(Character.toChars(it)) }
    if (glyphs.isNotEmpty()) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color(colours.glyph).toArgb(); textAlign = Paint.Align.CENTER }
        for (particle in BackgroundMath.makeParticles(glyphCount = glyphs.size)) {
            val frame = BackgroundMath.glyphFrame(particle, style, time * style.speed, light,
                size.width.toDouble(), size.height.toDouble()) ?: continue
            paint.alpha = (frame.alpha * 255).toInt()
            paint.textSize = (frame.size * 0.9).toFloat()
            rotate(frame.rotation.toFloat(), pivot = Offset(frame.x.toFloat(), frame.y.toFloat())) {
                drawIntoCanvas { it.nativeCanvas.drawText(glyphs[frame.sprite], frame.x.toFloat(),
                    (frame.y + frame.size * 0.32).toFloat(), paint) }
            }
        }
    }
    for (speck in BackgroundMath.makeSpecks().take(style.specks)) {
        val frame = BackgroundMath.speckFrame(speck, style, time, size.width.toDouble(), size.height.toDouble())
        drawCircle(Color(colours.speck).copy(alpha = frame.alpha.toFloat()), radius = frame.radius.toFloat(),
            center = Offset(frame.x.toFloat(), frame.y.toFloat()))
    }
    val glow = Color(colours.glow)
    val centre = Offset(size.width * 0.5f, size.height * if (style.glowFromTop) -0.1f else 1.05f)
    drawRect(Brush.radialGradient(listOf(glow.copy(alpha = (0.22 * light).toFloat()),
        glow.copy(alpha = (0.08 * light).toFloat()), Color.Transparent), center = centre, radius = size.height * 0.9f))
    drawRect(Brush.radialGradient(listOf(Color.Transparent, Color(colours.vignette).copy(alpha = colours.vignetteAlpha.toFloat())),
        center = center, radius = size.maxDimension * 0.75f))
    if (figures) scene.front?.let { image ->
        for (front in scene.fronts) {
            val box = BackgroundMath.figureBox(front, image.width.toDouble(), image.height.toDouble(),
                size.width.toDouble(), size.height.toDouble())
            scale(if (front.flipX) -1f else 1f, if (front.flipY) -1f else 1f,
                pivot = Offset((box.x + box.w / 2).toFloat(), (box.y + box.h / 2).toFloat())) {
                drawImage(image, dstOffset = IntOffset(box.x.toInt(), box.y.toInt()), dstSize = IntSize(box.w.toInt(), box.h.toInt()))
            }
        }
    }
}

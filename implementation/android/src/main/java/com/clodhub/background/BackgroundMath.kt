package com.clodhub.background

import com.clodhub.theme.*
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

class BackgroundException(val setting: String, val value: Any?) : IllegalArgumentException("Invalid background setting $setting") {
    val name = "InvalidSettings"
    val code = 1
    val data: Map<String, Any?> get() = mapOf("name" to setting, "value" to value)
}

data class BackgroundSettings(val style: String = "rising", val density: Int = 100, val speed: Int = 100) {
    companion object {
        fun installed(): BackgroundSettings = parse(BackgroundInstalled.values)

        fun parse(values: Map<String, Any?>): BackgroundSettings {
            var style = "rising"
            var density = 100
            var speed = 100
            for (name in listOf("style", "density", "speed")) {
                if (!values.containsKey(name)) continue
                val raw = values[name]
                if (raw is String && Regex("""\{\{[A-Za-z][A-Za-z0-9]*\}\}""").matches(raw)) continue
                if (name == "style") {
                    if (raw != "rising" && raw != "settling") throw BackgroundException(name, raw)
                    style = raw as String
                } else {
                    val number = when (raw) {
                        is Number -> raw.toDouble()
                        is String -> if (Regex("-?(?:0|[1-9][0-9]*)").matches(raw)) raw.toDoubleOrNull() else null
                        else -> null
                    }
                    if (number == null || !number.isFinite() || floor(number) != number ||
                        number < (if (name == "density") 0 else 1) || number > (if (name == "density") 150 else 200)) {
                        throw BackgroundException(name, raw)
                    }
                    if (name == "density") density = number.toInt() else speed = number.toInt()
                }
            }
            return BackgroundSettings(style, density, speed)
        }
    }
}

data class BackgroundStyle(val glowFromTop: Boolean, val speckUp: Boolean, val speed: Double, val glyphOpacity: Double, val specks: Int)
data class BackgroundColours(val fill: Long, val glyph: Long, val glow: Long, val speck: Long, val vignette: Long, val vignetteAlpha: Double)
data class GlyphParticle(val x: Double, val y: Double, val period: Double, val phase: Double, val spin: Double, val sway: Double, val sprite: Int)
data class Speck(val x: Double, val phase: Double, val period: Double, val size: Double, val wobble: Double)
data class GlyphFrame(val x: Double, val y: Double, val size: Double, val alpha: Double, val rotation: Double, val sprite: Int)
data class SpeckFrame(val x: Double, val y: Double, val radius: Double, val alpha: Double)
data class SceneFront(val at: String, val h: Double, val maxW: Double, val flipX: Boolean = false, val flipY: Boolean = false) {
    init { require(at in listOf("tl", "bl", "br") && h.isFinite() && maxW.isFinite()) }
}
data class FigureBox(val x: Double, val y: Double, val w: Double, val h: Double)

private class BackgroundRandom(var state: Long) {
    fun next(): Double {
        state = (state * 1664525 + 1013904223) and 0xffffffffL
        return state.toDouble() / 4294967296
    }
}

object BackgroundMath {
    fun style(settings: BackgroundSettings): BackgroundStyle {
        if (settings.style !in listOf("rising", "settling")) throw BackgroundException("style", settings.style)
        if (settings.density !in 0..150) throw BackgroundException("density", settings.density)
        if (settings.speed !in 1..200) throw BackgroundException("speed", settings.speed)
        return BackgroundStyle(settings.style == "settling", settings.style == "rising",
            settings.speed.toDouble() / 100, 0.2 + 0.003 * settings.density, floor(0.8 * settings.density + 0.5).toInt())
    }

    fun colours(tokens: ThemeTokens): BackgroundColours {
        val base = tokens.colour.surface.base
        val dark = tokens.scheme == "dark"
        return BackgroundColours(base,
            colourOver(extraColour(tokens, "backgroundGlyph") ?: tokens.colour.action.primary, base),
            colourOver(extraColour(tokens, "backgroundGlow") ?: adjustLightness(tokens.colour.action.primary, if (dark) 0.1 else -0.1), base),
            colourOver(extraColour(tokens, "backgroundSpeck") ?: tokens.colour.text.primary, base),
            if (dark) 0xff000000L else colourOver(tokens.colour.text.primary, base), if (dark) 0.75 else 0.15)
    }

    fun makeParticles(count: Int = 14, glyphCount: Int = 4): List<GlyphParticle> {
        require(count >= 0 && glyphCount > 0)
        return List(count) { index ->
            val random = BackgroundRandom(index.toLong() * 7919 + 13)
            GlyphParticle(random.next() * 1.6 - 0.8, random.next() * 1.4 - 0.7, 14 + random.next() * 12,
                random.next(), (random.next() - 0.5) * 30, random.next() * 6.283, floor(random.next() * glyphCount).toInt())
        }
    }

    fun makeSpecks(count: Int = 120): List<Speck> {
        require(count >= 0)
        return List(count) { index ->
            val random = BackgroundRandom(index.toLong() * 31 + 7)
            Speck(random.next(), random.next(), 18 + random.next() * 20, 1.5 + random.next() * 2.5, random.next() * 6.283)
        }
    }

    fun flicker(style: BackgroundStyle, time: Double): Double =
        if (style.glowFromTop) 0.75 + 0.1 * sin(time * 0.7) else 0.6 + 0.2 * sin(time * 1.3) * sin(time * 0.7)

    private fun clamp(value: Double): Double = min(1.0, max(0.0, value))

    fun glyphFrame(p: GlyphParticle, style: BackgroundStyle, t: Double, light: Double,
                   width: Double, height: Double, sizeBase: Double = width): GlyphFrame? {
        val z = 1 - ((t / p.period + p.phase) % 1)
        val depth = 0.08 + z * 0.92
        val x = width * (0.5 + p.x / depth * 0.5 + 0.02 * sin(t * 0.6 + p.sway))
        val y = height * (0.5 + p.y / depth * 0.5 + 0.015 * sin(t * 0.8 + p.sway * 2))
        val size = sizeBase * (0.1 / depth)
        if (x < -size || x > width + size || y < -size || y > height + size) return null
        val alpha = style.glyphOpacity * clamp((1 - z) * 4) * clamp(z * 5) * (0.6 + 0.4 * min(light, 1.2)) * (1 - depth * 0.5)
        return if (alpha <= 0.01) null else GlyphFrame(x, y, size, alpha, p.spin * (1 - z), p.sprite)
    }

    fun speckFrame(p: Speck, style: BackgroundStyle, t: Double, width: Double, height: Double): SpeckFrame {
        val phase = (t / p.period + p.phase) % 1
        val y = if (style.speckUp) 1 - phase else phase
        val x = p.x + 0.02 * sin(t * 0.5 + p.wobble)
        val alpha = (0.25 + 0.2 * sin(t * 1.3 + p.wobble)) * clamp(1 - abs(y - 0.5) * 1.2)
        return SpeckFrame(x * width, y * height, p.size, alpha)
    }

    fun figureBox(front: SceneFront, imageWidth: Double, imageHeight: Double, width: Double, height: Double): FigureBox {
        require(imageWidth > 0 && imageHeight > 0)
        val scale = min(front.h * height / imageHeight, front.maxW * width / imageWidth)
        val w = imageWidth * scale
        val h = imageHeight * scale
        return FigureBox(if (front.at == "br") width - w else 0.0, if (front.at == "tl") 0.0 else height - h, w, h)
    }
}

class BackgroundClock {
    private var elapsed = 0.0
    private var started: Double? = null

    fun time(now: Double): Double = elapsed + (started?.let { max(0.0, now - it) } ?: 0.0)
    fun setRunning(running: Boolean, now: Double) {
        if (running && started == null) started = now
        else if (!running && started != null) { elapsed = time(now); started = null }
    }
}

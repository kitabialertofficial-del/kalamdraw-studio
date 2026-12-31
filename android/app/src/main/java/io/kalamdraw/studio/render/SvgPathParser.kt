package io.kalamdraw.studio.render

import android.graphics.Path
import android.graphics.RectF
import kotlin.math.*

/**
 * Pure Kotlin SVG Path (`d`) parser supporting M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a, Z/z.
 * Produces native android.graphics.Path for hardware-accelerated MediaCodec Surface rendering.
 */
object SvgPathParser {
    private val TOKEN_REGEX =
        Regex("""[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?""")

    fun parse(d: String): Path {
        val path = Path()
        val tokens = TOKEN_REGEX.findAll(d).map { it.value }.toList()
        if (tokens.isEmpty()) return path

        var i = 0
        var cmd = ' '
        var lastCmd = ' '
        var cx = 0f
        var cy = 0f
        var sx = 0f
        var sy = 0f
        var lastCtrlX = 0f
        var lastCtrlY = 0f

        fun nextFloat(): Float {
            if (i >= tokens.lengthOrSize()) return 0f
            return tokens[i++].toFloatOrNull() ?: 0f
        }

        fun hasNumber(): Boolean =
            i < tokens.size && !(tokens[i].length == 1 && tokens[i][0].isLetter())

        while (i < tokens.size) {
            val tok = tokens[i]
            if (tok.length == 1 && tok[0].isLetter()) {
                cmd = tok[0]
                i++
            } else if (cmd == ' ') {
                break
            }

            when (cmd) {
                'M', 'm' -> {
                    val rel = cmd == 'm'
                    val nx = (if (rel) cx else 0f) + nextFloat()
                    val ny = (if (rel) cy else 0f) + nextFloat()
                    cx = nx
                    cy = ny
                    sx = nx
                    sy = ny
                    path.moveTo(cx, cy)
                    cmd = if (rel) 'l' else 'L'
                }
                'L', 'l' -> {
                    val rel = cmd == 'l'
                    while (hasNumber()) {
                        cx = (if (rel) cx else 0f) + nextFloat()
                        cy = (if (rel) cy else 0f) + nextFloat()
                        path.lineTo(cx, cy)
                    }
                }
                'H', 'h' -> {
                    val rel = cmd == 'h'
                    while (hasNumber()) {
                        cx = (if (rel) cx else 0f) + nextFloat()
                        path.lineTo(cx, cy)
                    }
                }
                'V', 'v' -> {
                    val rel = cmd == 'v'
                    while (hasNumber()) {
                        cy = (if (rel) cy else 0f) + nextFloat()
                        path.lineTo(cx, cy)
                    }
                }
                'C', 'c' -> {
                    val rel = cmd == 'c'
                    while (hasNumber()) {
                        val x1 = (if (rel) cx else 0f) + nextFloat()
                        val y1 = (if (rel) cy else 0f) + nextFloat()
                        val x2 = (if (rel) cx else 0f) + nextFloat()
                        val y2 = (if (rel) cy else 0f) + nextFloat()
                        val x = (if (rel) cx else 0f) + nextFloat()
                        val y = (if (rel) cy else 0f) + nextFloat()
                        path.cubicTo(x1, y1, x2, y2, x, y)
                        lastCtrlX = x2
                        lastCtrlY = y2
                        cx = x
                        cy = y
                    }
                }
                'S', 's' -> {
                    val rel = cmd == 's'
                    while (hasNumber()) {
                        val x1 = if (lastCmd in charArrayOf('C', 'c', 'S', 's')) 2f * cx - lastCtrlX else cx
                        val y1 = if (lastCmd in charArrayOf('C', 'c', 'S', 's')) 2f * cy - lastCtrlY else cy
                        val x2 = (if (rel) cx else 0f) + nextFloat()
                        val y2 = (if (rel) cy else 0f) + nextFloat()
                        val x = (if (rel) cx else 0f) + nextFloat()
                        val y = (if (rel) cy else 0f) + nextFloat()
                        path.cubicTo(x1, y1, x2, y2, x, y)
                        lastCtrlX = x2
                        lastCtrlY = y2
                        cx = x
                        cy = y
                    }
                }
                'Q', 'q' -> {
                    val rel = cmd == 'q'
                    while (hasNumber()) {
                        val x1 = (if (rel) cx else 0f) + nextFloat()
                        val y1 = (if (rel) cy else 0f) + nextFloat()
                        val x = (if (rel) cx else 0f) + nextFloat()
                        val y = (if (rel) cy else 0f) + nextFloat()
                        path.quadTo(x1, y1, x, y)
                        lastCtrlX = x1
                        lastCtrlY = y1
                        cx = x
                        cy = y
                    }
                }
                'T', 't' -> {
                    val rel = cmd == 't'
                    while (hasNumber()) {
                        val x1 = if (lastCmd in charArrayOf('Q', 'q', 'T', 't')) 2f * cx - lastCtrlX else cx
                        val y1 = if (lastCmd in charArrayOf('Q', 'q', 'T', 't')) 2f * cy - lastCtrlY else cy
                        val x = (if (rel) cx else 0f) + nextFloat()
                        val y = (if (rel) cy else 0f) + nextFloat()
                        path.quadTo(x1, y1, x, y)
                        lastCtrlX = x1
                        lastCtrlY = y1
                        cx = x
                        cy = y
                    }
                }
                'A', 'a' -> {
                    val rel = cmd == 'a'
                    while (hasNumber()) {
                        val rx = abs(nextFloat())
                        val ry = abs(nextFloat())
                        val rot = nextFloat()
                        val largeArc = nextFloat() != 0f
                        val sweep = nextFloat() != 0f
                        val x = (if (rel) cx else 0f) + nextFloat()
                        val y = (if (rel) cy else 0f) + nextFloat()
                        drawSvgArc(path, cx, cy, x, y, rx, ry, rot, largeArc, sweep)
                        cx = x
                        cy = y
                    }
                }
                'Z', 'z' -> {
                    path.close()
                    cx = sx
                    cy = sy
                }
                else -> i++
            }
            lastCmd = cmd
        }
        return path
    }

    private fun List<String>.lengthOrSize() = size

    private fun drawSvgArc(
        path: Path,
        x0: Float,
        y0: Float,
        x: Float,
        y: Float,
        rxIn: Float,
        ryIn: Float,
        phiDeg: Float,
        largeArc: Boolean,
        sweep: Boolean
    ) {
        if (rxIn == 0f || ryIn == 0f || (x0 == x && y0 == y)) {
            path.lineTo(x, y)
            return
        }
        var rx = rxIn.toDouble()
        var ry = ryIn.toDouble()
        val phi = Math.toRadians(phiDeg.toDouble())
        val cosPhi = cos(phi)
        val sinPhi = sin(phi)
        val dx2 = (x0 - x) / 2.0
        val dy2 = (y0 - y) / 2.0
        val x1p = cosPhi * dx2 + sinPhi * dy2
        val y1p = -sinPhi * dx2 + cosPhi * dy2

        val lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
        if (lambda > 1.0) {
            val s = sqrt(lambda)
            rx *= s
            ry *= s
        }

        val rx2 = rx * rx
        val ry2 = ry * ry
        val num = max(0.0, rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p)
        val den = (rx2 * y1p * y1p + ry2 * x1p * x1p).let { if (it < 1e-6) 1e-6 else it }
        val sign = if (largeArc == sweep) -1.0 else 1.0
        val coef = sign * sqrt(num / den)
        val cxp = coef * ((rx * y1p) / ry)
        val cyp = coef * (-(ry * x1p) / rx)

        val cx = cosPhi * cxp - sinPhi * cyp + (x0 + x) / 2.0
        val cy = sinPhi * cxp + cosPhi * cyp + (y0 + y) / 2.0

        fun vecAngle(ux: Double, uy: Double, vx: Double, vy: Double): Double {
            val dot = ux * vx + uy * vy
            val len = (hypot(ux, uy) * hypot(vx, vy)).let { if (it < 1e-6) 1.0 else it }
            val ang = acos(max(-1.0, min(1.0, dot / len)))
            return if (ux * vy - uy * vx < 0) -ang else ang
        }

        val theta1 = vecAngle(1.0, 0.0, (x1p - cxp) / rx, (y1p - cyp) / ry)
        var dTheta = vecAngle(
            (x1p - cxp) / rx,
            (y1p - cyp) / ry,
            (-x1p - cxp) / rx,
            (-y1p - cyp) / ry
        )
        if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI
        if (sweep && dTheta < 0) dTheta += 2 * Math.PI

        val steps = 16
        for (s in 1..steps) {
            val th = theta1 + (dTheta * s) / steps
            val px = cx + cosPhi * rx * cos(th) - sinPhi * ry * sin(th)
            val py = cy + sinPhi * rx * cos(th) + cosPhi * ry * sin(th)
            path.lineTo(px.toFloat(), py.toFloat())
        }
    }
}

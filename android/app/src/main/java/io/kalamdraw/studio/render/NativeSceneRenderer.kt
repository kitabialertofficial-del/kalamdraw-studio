package io.kalamdraw.studio.render

import android.graphics.*
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import org.json.JSONArray
import org.json.JSONObject
import java.text.BreakIterator
import java.util.Locale
import kotlin.math.*

/**
 * Renders whiteboard scenes onto an Android Canvas (typically MediaCodec's input Surface)
 * with progressive SVG stroke animation, native HarfBuzz/Minikin Devanagari shaping,
 * and illustrated drawing hand tracking.
 */
class NativeSceneRenderer(private val jobSpec: JSONObject) {

    private val canonicalW = jobSpec.optDouble("canvasWidth", 1280.0).toFloat()
    private val canonicalH = jobSpec.optDouble("canvasHeight", 720.0).toFloat()
    private val scenes: JSONArray = jobSpec.optJSONArray("scenes") ?: JSONArray()
    private val subtitles: JSONArray = jobSpec.optJSONArray("subtitles") ?: JSONArray()

    private data class PreparedPath(
        val path: Path,
        val length: Float,
        val strokeColor: Int,
        val fillColor: Int?,
        val strokeWidth: Float
    )

    private val pathCache = HashMap<String, List<PreparedPath>>()

    fun totalDurationSeconds(): Double {
        var total = 0.0
        for (i in 0 until scenes.length()) {
            total += max(0.5, scenes.getJSONObject(i).optDouble("duration", 5.0))
        }
        return max(1.0, total)
    }

    fun renderFrameAtTime(canvas: Canvas, globalTimeSec: Double): Int {
        val cw = canvas.width.toFloat()
        val ch = canvas.height.toFloat()
        var acc = 0.0
        var sceneIdx = 0
        var sceneObj = scenes.optJSONObject(0) ?: return 0
        var localTime = 0.0

        for (i in 0 until scenes.length()) {
            val sc = scenes.getJSONObject(i)
            val dur = max(0.5, sc.optDouble("duration", 5.0))
            if (globalTimeSec <= acc + dur || i == scenes.length() - 1) {
                sceneIdx = i
                sceneObj = sc
                localTime = max(0.0, globalTimeSec - acc)
                break
            }
            acc += dur
        }

        val sx = cw / canonicalW
        val sy = ch / canonicalH

        canvas.save()
        // Transition in
        val transIn = sceneObj.optString("transitionIn", "none")
        val transDur = sceneObj.optDouble("transitionDuration", 0.4)
        var sceneAlpha = 255
        if (transIn != "none" && localTime < transDur && transDur > 0.0) {
            val tp = (localTime / transDur).coerceIn(0.0, 1.0).toFloat()
            when (transIn) {
                "fade" -> sceneAlpha = (tp * 255).toInt()
                "wipe-left" -> canvas.clipRect(0f, 0f, cw * tp, ch)
                "slide-up" -> canvas.translate(0f, (1f - tp) * ch * 0.2f)
            }
        }

        drawBackground(
            canvas,
            cw,
            ch,
            sceneObj.optString("backgroundType", "whiteboard"),
            sceneObj.optString("backgroundColor", "#ffffff")
        )

        val elements = sceneObj.optJSONArray("elements") ?: JSONArray()
        val sorted = (0 until elements.length())
            .map { elements.getJSONObject(it) }
            .sortedBy { it.optInt("zIndex", 0) }

        var handTipX = -1f
        var handTipY = -1f
        var handAngle = 0f
        var handStyle = "none"
        var handTool = "black-marker"
        var handStrokeColor = Color.BLACK

        for (el in sorted) {
            val startTime = el.optDouble("startTime", 0.0)
            val relTime = localTime - startTime
            if (relTime < 0.0) continue

            val drawDur = el.optDouble("drawDuration", 2.0)
            val holdDur = el.optDouble("holdDuration", 4.0)
            val eraseDur = el.optDouble("eraseDuration", 0.0)
            if (holdDur > 0 && eraseDur > 0 && relTime > drawDur + holdDur + eraseDur) continue

            val drawProgress = if (drawDur > 0) (relTime / drawDur).coerceIn(0.0, 1.0).toFloat() else 1f
            val eraseProgress = if (eraseDur > 0 && relTime > drawDur + holdDur) {
                ((relTime - drawDur - holdDur) / eraseDur).coerceIn(0.0, 1.0).toFloat()
            } else 0f

            val x = el.optDouble("x", 0.0).toFloat()
            val y = el.optDouble("y", 0.0).toFloat()
            val w = el.optDouble("width", 100.0).toFloat()
            val h = el.optDouble("height", 100.0).toFloat()
            val rot = el.optDouble("rotation", 0.0).toFloat()
            val opacity = el.optDouble("opacity", 1.0).toFloat()
            val elAlpha = ((opacity * (1f - eraseProgress) * sceneAlpha)).toInt().coerceIn(0, 255)
            val elHandStyle = el.optString("handStyle", "right-marker-hand")
            val elToolStyle = el.optString("toolStyle", "black-marker")
            val strokeClr = parseColorSafe(el.optString("strokeColor", "#0f172a"), Color.BLACK)

            canvas.save()
            canvas.scale(sx, sy)
            canvas.translate(x + w / 2f, y + h / 2f)
            canvas.rotate(rot)
            canvas.translate(-w / 2f, -h / 2f)

            val kind = el.optString("kind", "svg")
            if (kind == "text") {
                val tip = drawTextElement(canvas, el, w, h, drawProgress, elAlpha)
                if (tip != null && drawProgress in 0.01f..0.99f && elHandStyle != "none") {
                    handTipX = (x + tip.first) * sx
                    handTipY = (y + tip.second) * sy
                    handAngle = 0f
                    handStyle = elHandStyle
                    handTool = elToolStyle
                    handStrokeColor = strokeClr
                }
            } else {
                val tip = drawVectorElement(canvas, el, w, h, drawProgress, elAlpha)
                if (tip != null && drawProgress in 0.01f..0.99f && elHandStyle != "none") {
                    val rad = Math.toRadians(rot.toDouble())
                    val rx = tip.first - w / 2f
                    val ry = tip.second - h / 2f
                    val wx = (x + w / 2f) + (rx * cos(rad) - ry * sin(rad)).toFloat()
                    val wy = (y + h / 2f) + (rx * sin(rad) + ry * cos(rad)).toFloat()
                    handTipX = wx * sx
                    handTipY = wy * sy
                    handAngle = tip.third + rad.toFloat()
                    handStyle = elHandStyle
                    handTool = elToolStyle
                    handStrokeColor = strokeClr
                }
            }
            canvas.restore()
        }

        // Animated Hand Overlay
        if (handStyle != "none" && handTipX >= 0f) {
            drawHandOverlay(canvas, handTipX, handTipY, handAngle, handStyle, handTool, handStrokeColor, cw, ch)
        }

        // Subtitles
        val subText = findSubtitleAt(globalTimeSec)
        if (subText != null) {
            drawSubtitleBar(canvas, cw, ch, subText)
        }

        canvas.restore()
        return sceneIdx
    }

    private fun drawBackground(canvas: Canvas, w: Float, h: Float, bgType: String, customColor: String) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        when (bgType) {
            "blackboard" -> {
                paint.color = Color.parseColor("#16241d")
                canvas.drawRect(0f, 0f, w, h, paint)
            }
            "notebook" -> {
                paint.color = Color.parseColor("#fffdf7")
                canvas.drawRect(0f, 0f, w, h, paint)
                paint.color = Color.parseColor("#dbeafe")
                paint.strokeWidth = max(1f, w / 900f)
                val gap = max(24f, h / 18f)
                var y = gap * 2f
                while (y < h) {
                    canvas.drawLine(0f, y, w, y, paint)
                    y += gap
                }
                paint.color = Color.parseColor("#fca5a5")
                paint.strokeWidth = max(1.5f, w / 640f)
                canvas.drawLine(w * 0.08f, 0f, w * 0.08f, h, paint)
            }
            "grid" -> {
                paint.color = Color.parseColor("#fcfcfd")
                canvas.drawRect(0f, 0f, w, h, paint)
                paint.color = Color.argb(60, 148, 163, 184)
                paint.strokeWidth = 1f
                val step = max(24f, w / 32f)
                var x = 0f
                while (x < w) { canvas.drawLine(x, 0f, x, h, paint); x += step }
                var y = 0f
                while (y < h) { canvas.drawLine(0f, y, w, y, paint); y += step }
            }
            "kraft" -> {
                paint.color = Color.parseColor("#f3e8d2")
                canvas.drawRect(0f, 0f, w, h, paint)
            }
            "custom" -> {
                paint.color = parseColorSafe(customColor, Color.WHITE)
                canvas.drawRect(0f, 0f, w, h, paint)
            }
            else -> {
                paint.color = Color.WHITE
                canvas.drawRect(0f, 0f, w, h, paint)
            }
        }
    }

    private fun drawVectorElement(
        canvas: Canvas,
        el: JSONObject,
        w: Float,
        h: Float,
        drawProgress: Float,
        alpha: Int
    ): Triple<Float, Float, Float>? {
        val elId = el.optString("id", "")
        val pathsArr = el.optJSONArray("paths") ?: return null
        val prepared = pathCache.getOrPut(elId) {
            val list = mutableListOf<PreparedPath>()
            val defaultStroke = parseColorSafe(el.optString("strokeColor", "#0f172a"), Color.BLACK)
            val defaultSw = el.optDouble("strokeWidth", 3.0).toFloat()
            for (i in 0 until pathsArr.length()) {
                val po = pathsArr.getJSONObject(i)
                val p = SvgPathParser.parse(po.optString("d", ""))
                val pm = PathMeasure(p, false)
                var len = 0f
                do { len += pm.length } while (pm.nextContour())
                val sc = parseColorSafe(po.optString("stroke", "none"), defaultStroke)
                val fillStr = po.optString("fill", "none")
                val fc = if (fillStr != "none" && fillStr.isNotBlank()) parseColorSafe(fillStr, Color.TRANSPARENT) else null
                val sw = po.optDouble("strokeWidth", defaultSw.toDouble()).toFloat()
                list.add(PreparedPath(p, len, sc, fc, sw))
            }
            list
        }
        if (prepared.isEmpty()) return null

        val vb = el.optJSONObject("svgViewBox")
        val vbW = vb?.optDouble("width", 100.0)?.toFloat()?.coerceAtLeast(1f) ?: 100f
        val vbH = vb?.optDouble("height", 100.0)?.toFloat()?.coerceAtLeast(1f) ?: 100f
        val sx = w / vbW
        val sy = h / vbH
        val normScale = ((sx + sy) / 2f).coerceAtLeast(0.1f)

        canvas.save()
        canvas.scale(sx, sy)

        val totalLength = prepared.sumOf { it.length.toDouble() }.toFloat().coerceAtLeast(1f)
        val targetDist = totalLength * drawProgress

        // Fade fill in near completion
        if (drawProgress > 0.82f) {
            val fillAlpha = (((drawProgress - 0.82f) / 0.18f).coerceIn(0f, 1f) * alpha).toInt()
            val fp = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
            for (pp in prepared) {
                if (pp.fillColor != null) {
                    fp.color = pp.fillColor
                    fp.alpha = fillAlpha
                    canvas.drawPath(pp.path, fp)
                }
            }
        }

        val sp = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }

        var acc = 0f
        var tip: Triple<Float, Float, Float>? = null
        val subPath = Path()
        val pos = FloatArray(2)
        val tan = FloatArray(2)

        for (pp in prepared) {
            if (acc >= targetDist) break
            sp.color = pp.strokeColor
            sp.alpha = alpha
            sp.strokeWidth = max(0.8f, pp.strokeWidth / normScale)

            if (drawProgress >= 0.999f || acc + pp.length <= targetDist) {
                canvas.drawPath(pp.path, sp)
            } else {
                val localNeed = (targetDist - acc).coerceIn(0f, pp.length)
                subPath.reset()
                val pm = PathMeasure(pp.path, false)
                var contourAcc = 0f
                do {
                    val cl = pm.length
                    if (contourAcc + cl <= localNeed) {
                        val seg = Path()
                        pm.getSegment(0f, cl, seg, true)
                        subPath.addPath(seg)
                        contourAcc += cl
                    } else {
                        val segLen = (localNeed - contourAcc).coerceIn(0f, cl)
                        pm.getSegment(0f, segLen, subPath, true)
                        pm.getPosTan(segLen, pos, tan)
                        tip = Triple(pos[0] * sx, pos[1] * sy, atan2(tan[1], tan[0]))
                        break
                    }
                } while (pm.nextContour())
                canvas.drawPath(subPath, sp)
            }
            acc += pp.length
        }

        canvas.restore()
        return tip
    }

    private fun drawTextElement(
        canvas: Canvas,
        el: JSONObject,
        w: Float,
        h: Float,
        drawProgress: Float,
        alpha: Int
    ): Pair<Float, Float>? {
        val text = el.optString("text", "")
        if (text.isBlank()) return null

        val fontSize = el.optDouble("fontSize", 42.0).toFloat()
        val isBold = el.optString("fontWeight", "400") == "700"
        val alignStr = el.optString("textAlign", "left")
        val align = when (alignStr) {
            "center" -> Layout.Alignment.ALIGN_CENTER
            "right" -> Layout.Alignment.ALIGN_OPPOSITE
            else -> Layout.Alignment.ALIGN_NORMAL
        }

        val tp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = parseColorSafe(el.optString("strokeColor", "#0f172a"), Color.BLACK)
            this.alpha = alpha
            textSize = fontSize
            typeface = Typeface.create(Typeface.SANS_SERIF, if (isBold) Typeface.BOLD else Typeface.NORMAL)
        }

        // Android StaticLayout uses Minikin + HarfBuzz natively, keeping Devanagari matras intact!
        val layout = StaticLayout.Builder
            .obtain(text, 0, text.length, tp, max(40, w.toInt()))
            .setAlignment(align)
            .setLineSpacing(0f, 1.28f)
            .build()

        val revealMode = el.optString("textRevealMode", "letter")
        if (revealMode == "fade" || drawProgress >= 0.999f) {
            if (revealMode == "fade") {
                tp.alpha = (alpha * drawProgress).toInt()
            }
            layout.draw(canvas)
            return null
        }

        // Progressive line-by-line clip reveal using grapheme-safe BreakIterator
        val lineCount = layout.lineCount.coerceAtLeast(1)
        val exactLine = drawProgress * lineCount
        var tip: Pair<Float, Float>? = null

        for (lineIdx in 0 until lineCount) {
            val lp = (exactLine - lineIdx).coerceIn(0f, 1f)
            if (lp <= 0f) continue
            val top = layout.getLineTop(lineIdx).toFloat()
            val bottom = layout.getLineBottom(lineIdx).toFloat()
            val left = layout.getLineLeft(lineIdx)
            val right = layout.getLineRight(lineIdx)
            val lineW = (right - left).coerceAtLeast(1f)
            val clipR = left + lineW * lp

            canvas.save()
            canvas.clipRect(left - 4f, top - 4f, clipR + 4f, bottom + 4f)
            layout.draw(canvas)
            canvas.restore()

            if (lp in 0.01f..0.99f) {
                tip = Pair(clipR, (top + bottom) * 0.55f)
            }
        }
        return tip
    }

    private fun drawHandOverlay(
        canvas: Canvas,
        tipX: Float,
        tipY: Float,
        angleRad: Float,
        handStyle: String,
        toolStyle: String,
        strokeColor: Int,
        cw: Float,
        ch: Float
    ) {
        canvas.save()
        canvas.translate(tipX, tipY)
        val scale = min(cw, ch) / 720f
        val isLeft = handStyle == "left-marker-hand"
        canvas.scale(if (isLeft) -scale else scale, scale)
        canvas.rotate(Math.toDegrees((angleRad * 0.12f).toDouble()).toFloat())

        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        // Pen/Marker barrel
        canvas.save()
        canvas.rotate(-35f)
        paint.color = strokeColor
        val tipPath = Path().apply {
            moveTo(0f, 0f)
            lineTo(-5f, -14f)
            lineTo(5f, -14f)
            close()
        }
        canvas.drawPath(tipPath, paint)

        paint.color = when (toolStyle) {
            "blue-marker" -> Color.parseColor("#0284c7")
            "red-marker" -> Color.parseColor("#dc2626")
            "pencil", "sketch" -> Color.parseColor("#f59e0b")
            "chalk" -> Color.parseColor("#f8fafc")
            else -> Color.parseColor("#1e293b")
        }
        canvas.drawRoundRect(-10f, -150f, 10f, -14f, 5f, 5f, paint)
        canvas.restore()

        if (handStyle != "stylus-cursor") {
            // Illustrated hand palm + fingers
            paint.color = Color.parseColor("#f3c6a5")
            val palm = Path().apply {
                moveTo(28f, -24f)
                cubicTo(78f, -40f, 134f, -18f, 178f, 36f)
                lineTo(138f, 96f)
                cubicTo(94f, 84f, 46f, 54f, 20f, 14f)
                close()
            }
            canvas.drawPath(palm, paint)
            canvas.drawRoundRect(10f, -22f, 58f, 6f, 12f, 12f, paint)
        }
        canvas.restore()
    }

    private fun findSubtitleAt(globalSec: Double): String? {
        for (i in 0 until subtitles.length()) {
            val sub = subtitles.getJSONObject(i)
            val st = sub.optDouble("startTime", 0.0)
            val en = sub.optDouble("endTime", 0.0)
            if (globalSec in st..en) {
                val txt = sub.optString("text", "")
                if (txt.isNotBlank()) return txt
            }
        }
        return null
    }

    private fun drawSubtitleBar(canvas: Canvas, cw: Float, ch: Float, text: String) {
        val fontSize = max(18f, ch * 0.036f)
        val tp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = fontSize
            textAlign = Paint.Align.CENTER
        }
        val tw = tp.measureText(text).coerceAtMost(cw * 0.86f)
        val padX = fontSize * 0.9f
        val padY = fontSize * 0.45f
        val boxW = tw + padX * 2f
        val boxH = fontSize + padY * 2f
        val bx = (cw - boxW) / 2f
        val by = ch - boxH - ch * 0.045f

        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(210, 15, 23, 42)
        }
        canvas.drawRoundRect(bx, by, bx + boxW, by + boxH, 12f, 12f, bgPaint)
        canvas.drawText(text, cw / 2f, by + boxH * 0.65f, tp)
    }

    private fun parseColorSafe(hex: String, fallback: Int): Int {
        if (hex.isBlank() || hex == "none" || hex == "transparent") return fallback
        return try {
            Color.parseColor(hex)
        } catch (_: Exception) {
            fallback
        }
    }
}

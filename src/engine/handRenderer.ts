import type { DrawingToolStyle, HandStyleId } from '../types/studio';

export interface HandDrawOptions {
  ctx: CanvasRenderingContext2D;
  tipX: number;
  tipY: number;
  angleRad: number;
  handStyle: HandStyleId;
  toolStyle: DrawingToolStyle;
  strokeColor: string;
  scale?: number;
  timeSec?: number;
}

function getToolBodyColor(toolStyle: DrawingToolStyle, strokeColor: string): string {
  switch (toolStyle) {
    case 'black-marker':
      return '#1e293b';
    case 'blue-marker':
      return '#0284c7';
    case 'red-marker':
      return '#dc2626';
    case 'pencil':
      return '#f59e0b';
    case 'chalk':
      return '#f8fafc';
    case 'brush':
      return '#78350f';
    case 'pen':
      return '#0f172a';
    case 'sketch':
      return '#334155';
    default:
      return strokeColor;
  }
}

/**
 * Draws an illustrated realistic drawing hand + tool (marker, pencil, chalk, pen, brush)
 * OR a crisp stylus cursor fallback at the exact active drawing tip coordinate (tipX, tipY).
 */
export function drawAnimatedHand({
  ctx,
  tipX,
  tipY,
  angleRad,
  handStyle,
  toolStyle,
  strokeColor,
  scale = 1,
  timeSec = 0,
}: HandDrawOptions): void {
  if (handStyle === 'none') return;

  ctx.save();
  ctx.translate(tipX, tipY);

  // Subtle organic writing oscillation when moving
  const wobble = Math.sin(timeSec * 22) * 0.025;
  const isLeft = handStyle.startsWith('left-');
  const baseScale = scale * (Math.min(ctx.canvas.width, ctx.canvas.height) / 720);

  if (handStyle === 'stylus-cursor') {
    ctx.scale(baseScale, baseScale);
    // Clean geometric stylus nib fallback
    ctx.rotate(-0.35 + wobble);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, 36);
    ctx.lineTo(26, 30);
    ctx.closePath();
    ctx.fillStyle = strokeColor || '#0f172a';
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(14, 32, 14, 88, 6);
    ctx.fillStyle = '#334155';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.restore();
    return;
  }

  // Offset slightly downward (+6px) so hand stays underneath drawn lines
  ctx.translate(0, 4);
  ctx.scale((isLeft ? -1 : 1) * baseScale, baseScale);
  const clampedAngle = Math.max(-0.28, Math.min(0.28, angleRad * 0.12)) + wobble;
  ctx.rotate(clampedAngle);

  // Drop shadow on whiteboard surface
  ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 10;

  const toolColor = getToolBodyColor(toolStyle, strokeColor);

  // 1. Drawing instrument tip at (0, 0) extending diagonally down-right inside hand grip
  ctx.save();
  ctx.rotate(2.25);

  if (toolStyle === 'chalk') {
    // Chalk stick
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-6, -92, 12, 92, 3);
    ctx.fill();
    ctx.stroke();
  } else if (toolStyle === 'pencil' || toolStyle === 'sketch') {
    // Sharpened wood + graphite cone
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-4, -12);
    ctx.lineTo(4, -12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.moveTo(-4, -12);
    ctx.lineTo(-7, -26);
    ctx.lineTo(7, -26);
    ctx.lineTo(4, -12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-7, -145, 14, 119);
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(-7, -158, 14, 13);
  } else {
    // Marker / Pen / Brush barrel
    ctx.fillStyle = strokeColor || '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-5, -14);
    ctx.lineTo(5, -14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-5, -14);
    ctx.lineTo(-9, -30);
    ctx.lineTo(9, -30);
    ctx.lineTo(5, -14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = toolColor;
    ctx.beginPath();
    ctx.roundRect(-10, -162, 20, 132, 5);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-5, -150, 4, 108);
  }
  ctx.restore();

  // 2. Illustrated Hand gripping the instrument
  const skinLight = handStyle === 'right-chalk-hand' ? '#d49b72' : '#f3c6a5';
  const skinShadow = handStyle === 'right-chalk-hand' ? '#b87d56' : '#dfa680';
  const sleeveColor = '#1e293b';

  // Palm & Wrist base
  ctx.fillStyle = skinLight;
  ctx.strokeStyle = skinShadow;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, -26);
  ctx.bezierCurveTo(78, -42, 134, -20, 178, 36);
  ctx.lineTo(138, 96);
  ctx.bezierCurveTo(96, 86, 48, 56, 22, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Curled middle/ring/pinky fingers
  for (let f = 0; f < 3; f++) {
    const oy = f * 18;
    ctx.beginPath();
    ctx.roundRect(22 + f * 6, -8 + oy, 38, 17, 8);
    ctx.fillStyle = f === 0 ? skinLight : skinShadow;
    ctx.fill();
    ctx.stroke();
  }

  // Index finger resting along marker barrel
  ctx.beginPath();
  ctx.moveTo(14, -24);
  ctx.bezierCurveTo(28, -58, 58, -68, 76, -42);
  ctx.bezierCurveTo(84, -28, 66, -12, 40, -14);
  ctx.closePath();
  ctx.fillStyle = skinLight;
  ctx.fill();
  ctx.stroke();

  // Thumb clamping across front
  ctx.beginPath();
  ctx.moveTo(8, -14);
  ctx.bezierCurveTo(32, -32, 62, -16, 56, 8);
  ctx.bezierCurveTo(48, 22, 18, 16, 8, -14);
  ctx.closePath();
  ctx.fillStyle = skinLight;
  ctx.fill();
  ctx.stroke();

  // Jacket/shirt cuff
  ctx.shadowBlur = 0;
  ctx.fillStyle = sleeveColor;
  ctx.beginPath();
  ctx.moveTo(134, 24);
  ctx.lineTo(240, 108);
  ctx.lineTo(192, 174);
  ctx.lineTo(108, 96);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

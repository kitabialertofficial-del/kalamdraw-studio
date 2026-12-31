import rough from 'roughjs';
import type { DrawingToolStyle, VectorPathData } from '../types/studio';

export interface SampledPoint {
  x: number;
  y: number;
  dist: number; // cumulative distance from start of path
  angle: number; // radians
  moveBreak?: boolean; // true if this point starts a new M subpath
}

export interface FlattenedPath {
  points: SampledPoint[];
  totalLength: number;
}

/**
 * Pure TypeScript SVG Path (`d`) flattener & length sampler.
 * Supports M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a, Z/z.
 * Works identically in Canvas, Headless Node/Vitest, and Web Workers.
 */
export function flattenSvgPath(d: string, stepsPerCurve = 14): FlattenedPath {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const points: SampledPoint[] = [];

  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  let lastCmd = '';
  let totalLength = 0;

  const num = (): number => {
    const val = parseFloat(tokens[i++] ?? '0');
    return Number.isFinite(val) ? val : 0;
  };

  const hasNum = (): boolean => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);

  const pushPt = (x: number, y: number, moveBreak = false) => {
    let dist = totalLength;
    let angle = 0;
    if (!moveBreak && points.length > 0) {
      const prev = points[points.length - 1];
      const dx = x - prev.x;
      const dy = y - prev.y;
      const seg = Math.hypot(dx, dy);
      dist = totalLength + seg;
      angle = seg > 0.001 ? Math.atan2(dy, dx) : prev.angle;
      totalLength = dist;
    } else if (points.length > 0) {
      angle = points[points.length - 1].angle;
    }
    points.push({ x, y, dist, angle, moveBreak });
  };

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      break;
    }

    switch (cmd) {
      case 'M':
      case 'm': {
        const rel = cmd === 'm';
        const nx = (rel ? cx : 0) + num();
        const ny = (rel ? cy : 0) + num();
        cx = nx;
        cy = ny;
        sx = nx;
        sy = ny;
        pushPt(cx, cy, true);
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L':
      case 'l': {
        const rel = cmd === 'l';
        while (hasNum()) {
          cx = (rel ? cx : 0) + num();
          cy = (rel ? cy : 0) + num();
          pushPt(cx, cy, false);
        }
        break;
      }
      case 'H':
      case 'h': {
        const rel = cmd === 'h';
        while (hasNum()) {
          cx = (rel ? cx : 0) + num();
          pushPt(cx, cy, false);
        }
        break;
      }
      case 'V':
      case 'v': {
        const rel = cmd === 'v';
        while (hasNum()) {
          cy = (rel ? cy : 0) + num();
          pushPt(cx, cy, false);
        }
        break;
      }
      case 'C':
      case 'c': {
        const rel = cmd === 'c';
        while (hasNum()) {
          const x1 = (rel ? cx : 0) + num();
          const y1 = (rel ? cy : 0) + num();
          const x2 = (rel ? cx : 0) + num();
          const y2 = (rel ? cy : 0) + num();
          const x = (rel ? cx : 0) + num();
          const y = (rel ? cy : 0) + num();
          const x0 = cx;
          const y0 = cy;
          for (let s = 1; s <= stepsPerCurve; s++) {
            const t = s / stepsPerCurve;
            const mt = 1 - t;
            const px = mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x;
            const py = mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y;
            pushPt(px, py, false);
          }
          lastCtrlX = x2;
          lastCtrlY = y2;
          cx = x;
          cy = y;
        }
        break;
      }
      case 'S':
      case 's': {
        const rel = cmd === 's';
        while (hasNum()) {
          const x1 =
            lastCmd === 'C' || lastCmd === 'c' || lastCmd === 'S' || lastCmd === 's'
              ? 2 * cx - lastCtrlX
              : cx;
          const y1 =
            lastCmd === 'C' || lastCmd === 'c' || lastCmd === 'S' || lastCmd === 's'
              ? 2 * cy - lastCtrlY
              : cy;
          const x2 = (rel ? cx : 0) + num();
          const y2 = (rel ? cy : 0) + num();
          const x = (rel ? cx : 0) + num();
          const y = (rel ? cy : 0) + num();
          const x0 = cx;
          const y0 = cy;
          for (let s = 1; s <= stepsPerCurve; s++) {
            const t = s / stepsPerCurve;
            const mt = 1 - t;
            const px = mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x;
            const py = mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y;
            pushPt(px, py, false);
          }
          lastCtrlX = x2;
          lastCtrlY = y2;
          cx = x;
          cy = y;
        }
        break;
      }
      case 'Q':
      case 'q': {
        const rel = cmd === 'q';
        while (hasNum()) {
          const x1 = (rel ? cx : 0) + num();
          const y1 = (rel ? cy : 0) + num();
          const x = (rel ? cx : 0) + num();
          const y = (rel ? cy : 0) + num();
          const x0 = cx;
          const y0 = cy;
          for (let s = 1; s <= stepsPerCurve; s++) {
            const t = s / stepsPerCurve;
            const mt = 1 - t;
            const px = mt * mt * x0 + 2 * mt * t * x1 + t * t * x;
            const py = mt * mt * y0 + 2 * mt * t * y1 + t * t * y;
            pushPt(px, py, false);
          }
          lastCtrlX = x1;
          lastCtrlY = y1;
          cx = x;
          cy = y;
        }
        break;
      }
      case 'T':
      case 't': {
        const rel = cmd === 't';
        while (hasNum()) {
          const x1 =
            lastCmd === 'Q' || lastCmd === 'q' || lastCmd === 'T' || lastCmd === 't'
              ? 2 * cx - lastCtrlX
              : cx;
          const y1 =
            lastCmd === 'Q' || lastCmd === 'q' || lastCmd === 'T' || lastCmd === 't'
              ? 2 * cy - lastCtrlY
              : cy;
          const x = (rel ? cx : 0) + num();
          const y = (rel ? cy : 0) + num();
          const x0 = cx;
          const y0 = cy;
          for (let s = 1; s <= stepsPerCurve; s++) {
            const t = s / stepsPerCurve;
            const mt = 1 - t;
            const px = mt * mt * x0 + 2 * mt * t * x1 + t * t * x;
            const py = mt * mt * y0 + 2 * mt * t * y1 + t * t * y;
            pushPt(px, py, false);
          }
          lastCtrlX = x1;
          lastCtrlY = y1;
          cx = x;
          cy = y;
        }
        break;
      }
      case 'A':
      case 'a': {
        const rel = cmd === 'a';
        while (hasNum()) {
          const rx = Math.abs(num());
          const ry = Math.abs(num());
          const xAxisRot = (num() * Math.PI) / 180;
          const largeArc = num() !== 0;
          const sweep = num() !== 0;
          const x = (rel ? cx : 0) + num();
          const y = (rel ? cy : 0) + num();
          const pts = approximateArc(cx, cy, rx, ry, xAxisRot, largeArc, sweep, x, y, stepsPerCurve);
          for (const p of pts) pushPt(p[0], p[1], false);
          cx = x;
          cy = y;
        }
        break;
      }
      case 'Z':
      case 'z': {
        if (Math.hypot(cx - sx, cy - sy) > 0.01) {
          pushPt(sx, sy, false);
        }
        cx = sx;
        cy = sy;
        break;
      }
      default: {
        i++;
      }
    }
    lastCmd = cmd;
  }

  return { points, totalLength };
}

function approximateArc(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  phi: number,
  fA: boolean,
  fS: boolean,
  x2: number,
  y2: number,
  steps: number
): [number, number][] {
  if (rxIn === 0 || ryIn === 0 || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  let rx = rxIn;
  let ry = ryIn;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p);
  const den = rx2 * y1p * y1p + ry2 * x1p * x1p || 1e-6;
  const sign = fA === fS ? -1 : 1;
  const coef = sign * Math.sqrt(num / den);
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
    const clamped = Math.max(-1, Math.min(1, dot / len));
    const ang = Math.acos(clamped);
    return ux * vy - uy * vx < 0 ? -ang : ang;
  };

  const theta1 = vecAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = vecAngle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fS && dTheta > 0) dTheta -= 2 * Math.PI;
  if (fS && dTheta < 0) dTheta += 2 * Math.PI;

  const out: [number, number][] = [];
  for (let s = 1; s <= steps; s++) {
    const theta = theta1 + (dTheta * s) / steps;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const px = cx + cosPhi * rx * cosT - sinPhi * ry * sinT;
    const py = cy + sinPhi * rx * cosT + cosPhi * ry * sinT;
    out.push([px, py]);
  }
  return out;
}

export function getPointAtDistance(flat: FlattenedPath, targetDist: number): SampledPoint | null {
  const { points } = flat;
  if (points.length === 0) return null;
  if (targetDist <= 0) return points[0];
  if (targetDist >= flat.totalLength) return points[points.length - 1];

  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].dist <= targetDist) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  if (b.moveBreak || b.dist === a.dist) return b;
  const t = (targetDist - a.dist) / (b.dist - a.dist);
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    dist: targetDist,
    angle: b.angle,
  };
}

/**
 * Converts Rough.js drawable operations into clean SVG path strings so both
 * browser Canvas and Android native Canvas renderers share identical sketchy geometry.
 */
export function convertPathWithRoughJs(
  paths: VectorPathData[],
  roughness: number,
  seed = 42
): VectorPathData[] {
  if (roughness <= 0.05) return paths;
  const gen = rough.generator();
  const out: VectorPathData[] = [];

  for (const p of paths) {
    const drawable = gen.path(p.d, {
      roughness,
      bowing: Math.min(2, roughness * 0.9),
      seed,
      stroke: p.stroke ?? '#1e293b',
      strokeWidth: p.strokeWidth ?? 3,
      fill: p.fill && p.fill !== 'none' ? p.fill : undefined,
      fillStyle: 'hachure',
      hachureGap: 8,
    });
    const pathInfos = gen.toPaths(drawable);
    for (const info of pathInfos) {
      out.push({
        d: info.d,
        stroke: info.stroke === 'none' ? p.stroke : info.stroke,
        strokeWidth: info.strokeWidth || p.strokeWidth || 3,
        fill: info.fill === 'none' ? 'none' : info.fill,
        opacity: p.opacity ?? 1,
      });
    }
  }
  return out.length > 0 ? out : paths;
}

/**
 * Parses raw SVG markup into normalized viewBox + VectorPathData[].
 */
export function parseSvgMarkupToPaths(svgText: string): {
  viewBox: { width: number; height: number };
  paths: VectorPathData[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  let width = 100;
  let height = 100;

  if (svgEl) {
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        width = parts[2];
        height = parts[3];
      }
    } else {
      const w = parseFloat(svgEl.getAttribute('width') ?? '100');
      const h = parseFloat(svgEl.getAttribute('height') ?? '100');
      if (Number.isFinite(w) && w > 0) width = w;
      if (Number.isFinite(h) && h > 0) height = h;
    }
  }

  const paths: VectorPathData[] = [];
  const elements = doc.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon');
  elements.forEach((el) => {
    const tag = el.tagName.toLowerCase();
    const stroke = el.getAttribute('stroke') ?? '#0f172a';
    const fill = el.getAttribute('fill') ?? 'none';
    const strokeWidth = parseFloat(el.getAttribute('stroke-width') ?? '2.5') || 2.5;
    let d = '';

    if (tag === 'path') {
      d = el.getAttribute('d') ?? '';
    } else if (tag === 'rect') {
      const x = parseFloat(el.getAttribute('x') ?? '0');
      const y = parseFloat(el.getAttribute('y') ?? '0');
      const w = parseFloat(el.getAttribute('width') ?? '0');
      const h = parseFloat(el.getAttribute('height') ?? '0');
      if (w > 0 && h > 0) d = `M${x},${y} L${x + w},${y} L${x + w},${y + h} L${x},${y + h} Z`;
    } else if (tag === 'circle') {
      const cx = parseFloat(el.getAttribute('cx') ?? '0');
      const cy = parseFloat(el.getAttribute('cy') ?? '0');
      const r = parseFloat(el.getAttribute('r') ?? '0');
      if (r > 0) d = `M${cx - r},${cy} A${r},${r} 0 1,0 ${cx + r},${cy} A${r},${r} 0 1,0 ${cx - r},${cy} Z`;
    } else if (tag === 'ellipse') {
      const cx = parseFloat(el.getAttribute('cx') ?? '0');
      const cy = parseFloat(el.getAttribute('cy') ?? '0');
      const rx = parseFloat(el.getAttribute('rx') ?? '0');
      const ry = parseFloat(el.getAttribute('ry') ?? '0');
      if (rx > 0 && ry > 0) {
        d = `M${cx - rx},${cy} A${rx},${ry} 0 1,0 ${cx + rx},${cy} A${rx},${ry} 0 1,0 ${cx - rx},${cy} Z`;
      }
    } else if (tag === 'line') {
      const x1 = el.getAttribute('x1') ?? '0';
      const y1 = el.getAttribute('y1') ?? '0';
      const x2 = el.getAttribute('x2') ?? '0';
      const y2 = el.getAttribute('y2') ?? '0';
      d = `M${x1},${y1} L${x2},${y2}`;
    } else if (tag === 'polyline' || tag === 'polygon') {
      const pts = (el.getAttribute('points') ?? '')
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (pts.length >= 4) {
        const segs: string[] = [`M${pts[0]},${pts[1]}`];
        for (let k = 2; k + 1 < pts.length; k += 2) {
          segs.push(`L${pts[k]},${pts[k + 1]}`);
        }
        if (tag === 'polygon') segs.push('Z');
        d = segs.join(' ');
      }
    }

    if (d.trim()) {
      paths.push({
        d,
        stroke: stroke === 'none' && fill !== 'none' ? fill : stroke,
        fill,
        strokeWidth,
      });
    }
  });

  return { viewBox: { width, height }, paths };
}

/**
 * Traces edges of an uploaded bitmap ImageData into drawable vector contour paths
 * so users can animate hand-drawing of imported photos/sketches offline.
 */
export function traceImageDataToPaths(
  imageData: ImageData,
  targetSize = 200,
  threshold = 70
): { viewBox: { width: number; height: number }; paths: VectorPathData[] } {
  const { width, height, data } = imageData;
  const step = Math.max(1, Math.floor(Math.max(width, height) / targetSize));
  const gw = Math.floor(width / step);
  const gh = Math.floor(height / step);

  const luma = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = (y * step * width + x * step) * 4;
      luma[y * gw + x] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }
  }

  const edge = new Uint8Array(gw * gh);
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const gx =
        -luma[(y - 1) * gw + (x - 1)] +
        luma[(y - 1) * gw + (x + 1)] -
        2 * luma[y * gw + (x - 1)] +
        2 * luma[y * gw + (x + 1)] -
        luma[(y + 1) * gw + (x - 1)] +
        luma[(y + 1) * gw + (x + 1)];
      const gy =
        -luma[(y - 1) * gw + (x - 1)] -
        2 * luma[(y - 1) * gw + x] -
        luma[(y - 1) * gw + (x + 1)] +
        luma[(y + 1) * gw + (x - 1)] +
        2 * luma[(y + 1) * gw + x] +
        luma[(y + 1) * gw + (x + 1)];
      if (Math.hypot(gx, gy) > threshold) {
        edge[y * gw + x] = 1;
      }
    }
  }

  const visited = new Uint8Array(gw * gh);
  const paths: VectorPathData[] = [];
  const dirs = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];

  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const startIdx = y * gw + x;
      if (!edge[startIdx] || visited[startIdx]) continue;
      const chain: [number, number][] = [];
      let cx = x;
      let cy = y;
      visited[startIdx] = 1;
      chain.push([cx, cy]);

      while (chain.length < 300) {
        let moved = false;
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx <= 0 || nx >= gw - 1 || ny <= 0 || ny >= gh - 1) continue;
          const ni = ny * gw + nx;
          if (edge[ni] && !visited[ni]) {
            visited[ni] = 1;
            cx = nx;
            cy = ny;
            chain.push([cx, cy]);
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }

      if (chain.length >= 4) {
        // Subsample chain by 2 for smooth strokes
        const dParts = [`M${chain[0][0]},${chain[0][1]}`];
        for (let k = 2; k < chain.length; k += 2) {
          dParts.push(`L${chain[k][0]},${chain[k][1]}`);
        }
        const last = chain[chain.length - 1];
        dParts.push(`L${last[0]},${last[1]}`);
        paths.push({ d: dParts.join(' '), stroke: '#0f172a', strokeWidth: 2, fill: 'none' });
      }
    }
  }

  return { viewBox: { width: gw, height: gh }, paths: paths.slice(0, 180) };
}

export function getToolStyleConfig(style: DrawingToolStyle): {
  defaultColor: string;
  widthMultiplier: number;
  alpha: number;
  roughnessBoost: number;
  chalkDust: boolean;
} {
  switch (style) {
    case 'black-marker':
      return { defaultColor: '#0f172a', widthMultiplier: 1.25, alpha: 1, roughnessBoost: 0, chalkDust: false };
    case 'blue-marker':
      return { defaultColor: '#0369a1', widthMultiplier: 1.25, alpha: 0.96, roughnessBoost: 0, chalkDust: false };
    case 'red-marker':
      return { defaultColor: '#b91c1c', widthMultiplier: 1.25, alpha: 0.96, roughnessBoost: 0, chalkDust: false };
    case 'pencil':
      return { defaultColor: '#334155', widthMultiplier: 0.72, alpha: 0.82, roughnessBoost: 0.45, chalkDust: false };
    case 'pen':
      return { defaultColor: '#1e293b', widthMultiplier: 0.65, alpha: 1, roughnessBoost: 0, chalkDust: false };
    case 'brush':
      return { defaultColor: '#0f172a', widthMultiplier: 1.85, alpha: 0.9, roughnessBoost: 0.15, chalkDust: false };
    case 'sketch':
      return { defaultColor: '#1e293b', widthMultiplier: 0.85, alpha: 0.9, roughnessBoost: 1.1, chalkDust: false };
    case 'chalk':
      return { defaultColor: '#f8fafc', widthMultiplier: 1.65, alpha: 0.86, roughnessBoost: 0.65, chalkDust: true };
  }
}

export interface BezierAnchor {
  x: number;
  y: number;
  handleInX?: number;
  handleInY?: number;
  handleOutX?: number;
  handleOutY?: number;
}

/**
 * Smooths a jagged polyline/SVG path using Chaikin corner-cutting + quadratic Bezier fitting.
 */
export function smoothSvgPath(d: string, iterations = 2): string {
  const flat = flattenSvgPath(d, 6);
  if (flat.points.length < 3) return d;

  // Split by moveBreak into subpaths
  const subpaths: Array<Array<{ x: number; y: number }>> = [];
  let cur: Array<{ x: number; y: number }> = [];
  for (const pt of flat.points) {
    if (pt.moveBreak && cur.length > 0) {
      subpaths.push(cur);
      cur = [];
    }
    cur.push({ x: pt.x, y: pt.y });
  }
  if (cur.length > 0) subpaths.push(cur);

  const outSegs: string[] = [];
  for (const sub of subpaths) {
    if (sub.length < 3) {
      outSegs.push(`M${sub[0].x.toFixed(1)},${sub[0].y.toFixed(1)} ` + sub.slice(1).map((p) => `L${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
      continue;
    }
    let pts = sub;
    for (let it = 0; it < iterations; it++) {
      const next: Array<{ x: number; y: number }> = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
        next.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    // Convert smoothed points to quadratic Bezier chain
    const parts = [`M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`];
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = ((pts[i].x + pts[i + 1].x) / 2).toFixed(1);
      const my = ((pts[i].y + pts[i + 1].y) / 2).toFixed(1);
      parts.push(`Q${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)} ${mx},${my}`);
    }
    const last = pts[pts.length - 1];
    parts.push(`L${last.x.toFixed(1)},${last.y.toFixed(1)}`);
    outSegs.push(parts.join(' '));
  }
  return outSegs.join(' ');
}

/**
 * Converts Bezier Pen anchors (with optional symmetric control handles) into an SVG cubic path.
 */
export function anchorsToBezierPath(anchors: BezierAnchor[], closed = false): string {
  if (anchors.length === 0) return '';
  if (anchors.length === 1) return `M${anchors[0].x.toFixed(1)},${anchors[0].y.toFixed(1)}`;
  const parts = [`M${anchors[0].x.toFixed(1)},${anchors[0].y.toFixed(1)}`];
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    const c1x = a.handleOutX ?? a.x + (b.x - a.x) * 0.33;
    const c1y = a.handleOutY ?? a.y + (b.y - a.y) * 0.33;
    const c2x = b.handleInX ?? b.x - (b.x - a.x) * 0.33;
    const c2y = b.handleInY ?? b.y - (b.y - a.y) * 0.33;
    parts.push(
      `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`
    );
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

/**
 * Extracts editable vertex nodes from an SVG `d` string and serializes back cleanly.
 */
export function extractEditableNodes(d: string, maxNodes = 28): Array<{ x: number; y: number }> {
  const flat = flattenSvgPath(d, 4);
  if (flat.points.length <= maxNodes) {
    return flat.points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }));
  }
  const step = Math.max(1, Math.floor(flat.points.length / maxNodes));
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < flat.points.length; i += step) {
    out.push({ x: Math.round(flat.points[i].x * 10) / 10, y: Math.round(flat.points[i].y * 10) / 10 });
  }
  return out;
}

export function nodesToSvgPath(nodes: Array<{ x: number; y: number }>, closed = false): string {
  if (nodes.length === 0) return '';
  const parts = [`M${nodes[0].x.toFixed(1)},${nodes[0].y.toFixed(1)}`];
  for (let i = 1; i < nodes.length; i++) {
    parts.push(`L${nodes[i].x.toFixed(1)},${nodes[i].y.toFixed(1)}`);
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}


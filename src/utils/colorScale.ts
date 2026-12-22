/**
 * Academic red-yellow-green heatmap color scales modeled closely after
 * classic parchment/antique-paper benchmark visualizations.
 */

interface RGB {
  r: number;
  g: number;
  b: number;
}

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function lerpColor(c1: RGB, c2: RGB, t: number): RGB {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    r: lerp(c1.r, c2.r, clamped),
    g: lerp(c1.g, c2.g, clamped),
    b: lerp(c1.b, c2.b, clamped),
  };
}

function toCss(c: RGB): string {
  return `rgb(${c.r}, ${c.g}, ${c.b})`;
}

// Color stops closely matching the user's reference OCR heatmap:
// Low error: vibrant herbal green -> soft olive -> amber ochre -> burnt orange -> deep crimson
const STOPS_ERROR: { at: number; rgb: RGB; lightText?: boolean }[] = [
  { at: 0, rgb: { r: 95, g: 184, b: 86 } },     // #5fb856 (0%)
  { at: 5, rgb: { r: 126, g: 192, b: 82 } },    // #7ec052 (5%)
  { at: 12, rgb: { r: 185, g: 184, b: 84 } },   // #b9b854 (12%)
  { at: 22, rgb: { r: 204, g: 152, b: 68 } },   // #cc9844 (22%)
  { at: 38, rgb: { r: 201, g: 98, b: 56 } },    // #c96238 (38%)
  { at: 60, rgb: { r: 178, g: 52, b: 38 } },    // #b23426 (60%)
  { at: 100, rgb: { r: 130, g: 24, b: 22 } },   // #821816 (100%)
];

export function getErrorRateStyle(errorRate: number): { backgroundColor: string; color: string } {
  const v = Math.max(0, Math.min(100, errorRate));
  for (let i = 0; i < STOPS_ERROR.length - 1; i++) {
    const curr = STOPS_ERROR[i];
    const next = STOPS_ERROR[i + 1];
    if (v >= curr.at && v <= next.at) {
      const t = (v - curr.at) / (next.at - curr.at);
      const rgb = lerpColor(curr.rgb, next.rgb, t);
      const useLightText = v >= 34;
      return {
        backgroundColor: toCss(rgb),
        color: useLightText ? '#fffdf8' : '#1f2318',
      };
    }
  }
  return { backgroundColor: '#821816', color: '#fffdf8' };
}

export function getScoreStyle(score: number): { backgroundColor: string; color: string } {
  // Higher is better: map 100 -> 0 error, 50 -> 60 error
  const pseudoError = Math.max(0, Math.min(100, (100 - score) * 1.45));
  return getErrorRateStyle(pseudoError);
}

export function getLatencyStyle(sec: number): { backgroundColor: string; color: string } {
  // Log-like visual mapping: 0.6s -> green, 5s -> olive green, 15s -> ochre, 35s+ -> burnt orange/red
  const normalized = Math.max(0, Math.min(100, (Math.log10(Math.max(0.5, sec) / 0.5) / Math.log10(120)) * 55));
  return getErrorRateStyle(normalized);
}

export function getGranularityStyle(granularity: string): { backgroundColor: string; color: string } {
  switch (granularity) {
    case '逐字':
      return { backgroundColor: '#5fb856', color: '#1b2416' };
    case '行列':
      return { backgroundColor: '#8dc45b', color: '#1f2618' };
    case '段落':
      return { backgroundColor: '#c96f3b', color: '#fffdf8' };
    default:
      return { backgroundColor: '#a32820', color: '#fffdf8' };
  }
}

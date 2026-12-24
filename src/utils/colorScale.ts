/**
 * Academic red-yellow-green heatmap color scales modeled closely after
 * classic parchment/antique-paper benchmark visualizations.
 */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface ErrorColorStop {
  at: number;
  rgb: RGB;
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

export function toCssRgb(c: RGB): string {
  return `rgb(${c.r}, ${c.g}, ${c.b})`;
}

// Continuous error-rate stops covering the entire 0%–100% range without gaps:
// Low error: herbal green -> soft olive -> amber ochre -> burnt orange -> deep crimson
export const ERROR_RATE_STOPS: ErrorColorStop[] = [
  { at: 0, rgb: { r: 95, g: 184, b: 86 } },     // #5fb856 (0%)
  { at: 5, rgb: { r: 126, g: 192, b: 82 } },    // #7ec052 (5%)
  { at: 12, rgb: { r: 185, g: 184, b: 84 } },   // #b9b854 (12%)
  { at: 22, rgb: { r: 204, g: 152, b: 68 } },   // #cc9844 (22%)
  { at: 38, rgb: { r: 201, g: 98, b: 56 } },    // #c96238 (38%)
  { at: 60, rgb: { r: 178, g: 52, b: 38 } },    // #b23426 (60%)
  { at: 100, rgb: { r: 130, g: 24, b: 22 } },   // #821816 (100%)
];

/**
 * Generates an evenly-spaced tick-aligned continuous CSS gradient across all
 * ERROR_RATE_STOPS so every threshold tick (0%, 5%, 12%, 22%, 38%, 60%, 100%)
 * aligns 1-to-1 with its color position on the legend bar.
 */
export function getErrorRateLegendGradient(): string {
  const lastIdx = ERROR_RATE_STOPS.length - 1;
  const stops = ERROR_RATE_STOPS.map((stop, idx) => {
    const pct = ((idx / lastIdx) * 100).toFixed(2);
    return `${toCssRgb(stop.rgb)} ${pct}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function getErrorRateStyle(errorRate: number): { backgroundColor: string; color: string } {
  const v = Math.max(0, Math.min(100, errorRate));
  for (let i = 0; i < ERROR_RATE_STOPS.length - 1; i++) {
    const curr = ERROR_RATE_STOPS[i];
    const next = ERROR_RATE_STOPS[i + 1];
    if (v >= curr.at && v <= next.at) {
      const t = (v - curr.at) / (next.at - curr.at);
      const rgb = lerpColor(curr.rgb, next.rgb, t);
      const useLightText = v >= 34;
      return {
        backgroundColor: toCssRgb(rgb),
        color: useLightText ? '#fffdf8' : '#1f2318',
      };
    }
  }
  return { backgroundColor: '#821816', color: '#fffdf8' };
}

export function getScoreStyle(score: number): { backgroundColor: string; color: string } {
  // Higher is better: map 100 -> 0 pseudo-error (green), 50 -> 72.5 pseudo-error (deep red)
  const pseudoError = Math.max(0, Math.min(100, (100 - score) * 1.45));
  return getErrorRateStyle(pseudoError);
}

export function getLatencyStyle(sec: number): { backgroundColor: string; color: string } {
  // Faster is better: 0.5s -> green, 5s -> olive, 15s -> ochre, 35s+ -> burnt orange/red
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

import { toPng } from 'html-to-image';

const fontDataUrlCache = new Map<string, string>();

function parseUnicodeRanges(rangeStr: string): Array<[number, number]> {
  if (!rangeStr || !rangeStr.trim()) {
    return [[0, 0x10ffff]];
  }
  const ranges: Array<[number, number]> = [];
  for (const rawPart of rangeStr.split(',')) {
    const part = rawPart.trim().replace(/^U\+/i, '');
    if (!part) continue;
    if (part.includes('?')) {
      const lo = parseInt(part.replace(/\?/g, '0'), 16);
      const hi = parseInt(part.replace(/\?/g, 'F'), 16);
      if (Number.isFinite(lo) && Number.isFinite(hi)) {
        ranges.push([lo, hi]);
      }
    } else if (part.includes('-')) {
      const [startHex, endHex] = part.split('-');
      const lo = parseInt(startHex, 16);
      const hi = parseInt(endHex, 16);
      if (Number.isFinite(lo) && Number.isFinite(hi)) {
        ranges.push([lo, hi]);
      }
    } else {
      const cp = parseInt(part, 16);
      if (Number.isFinite(cp)) {
        ranges.push([cp, cp]);
      }
    }
  }
  return ranges.length > 0 ? ranges : [[0, 0x10ffff]];
}

function codePointsIntersectRanges(codePoints: Set<number>, ranges: Array<[number, number]>): boolean {
  for (const cp of codePoints) {
    for (let i = 0; i < ranges.length; i++) {
      if (cp >= ranges[i][0] && cp <= ranges[i][1]) {
        return true;
      }
    }
  }
  return false;
}

function collectUsedFontFamilies(root: HTMLElement): Set<string> {
  const families = new Set<string>();
  const visit = (el: HTMLElement) => {
    const raw = el.style.fontFamily || window.getComputedStyle(el).fontFamily || '';
    for (const token of raw.split(',')) {
      const cleaned = token.trim().replace(/^["']|["']$/g, '');
      if (cleaned) families.add(cleaned);
    }
    for (let i = 0; i < el.children.length; i++) {
      const child = el.children[i];
      if (child instanceof HTMLElement) visit(child);
    }
  };
  visit(root);
  return families;
}

async function fetchFontShardAsDataUrl(url: string, signal: AbortSignal): Promise<string | null> {
  const cached = fontDataUrlCache.get(url);
  if (cached) return cached;

  try {
    const res = await fetch(url, { signal, cache: 'force-cache', mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('empty')));
      reader.onerror = () => reject(reader.error ?? new Error('read error'));
      reader.readAsDataURL(blob);
    });
    fontDataUrlCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * Embeds ONLY the `@font-face` unicode-range shards that actually match characters
 * inside `element`, reusing cached WOFF2 shards and bounding network wait to 1.2s
 * so offline or throttled environments fall back cleanly to local system serif/sans
 * fonts instead of stalling `html-to-image` across hundreds of unused CJK shards.
 */
async function buildSubsetFontEmbedCSS(element: HTMLElement, timeoutMs = 1200): Promise<string> {
  if (typeof document === 'undefined' || typeof navigator !== 'undefined' && navigator.onLine === false) {
    return '';
  }

  const text = element.textContent ?? '';
  const codePoints = new Set<number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && cp > 0x20) codePoints.add(cp);
  }
  if (codePoints.size === 0) return '';

  const usedFamilies = collectUsedFontFamilies(element);
  const matchingRules: Array<{ cssText: string; baseHref: string | null }> = [];

  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
      const fontRule = rule as CSSFontFaceRule;
      const family = fontRule.style.getPropertyValue('font-family').trim().replace(/^["']|["']$/g, '');
      if (!usedFamilies.has(family)) continue;
      const rangeProp = fontRule.style.getPropertyValue('unicode-range');
      const ranges = parseUnicodeRanges(rangeProp);
      if (!codePointsIntersectRanges(codePoints, ranges)) continue;
      matchingRules.push({ cssText: fontRule.cssText, baseHref: sheet.href });
    }
  }

  if (matchingRules.length === 0) return '';

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const urlPattern = /url\(["']?([^"')]+)["']?\)/g;
    const embeddedRules = await Promise.all(
      matchingRules.map(async ({ cssText, baseHref }) => {
        const matches = Array.from(cssText.matchAll(urlPattern));
        if (matches.length === 0) return '';
        let nextCss = cssText;
        for (const m of matches) {
          const rawUrl = m[1];
          if (rawUrl.startsWith('data:')) continue;
          const absUrl = baseHref && !/^https?:\/\//i.test(rawUrl) ? new URL(rawUrl, baseHref).href : rawUrl;
          const dataUrl = await fetchFontShardAsDataUrl(absUrl, controller.signal);
          if (!dataUrl) return '';
          nextCss = nextCss.replace(m[0], `url("${dataUrl}")`);
        }
        return nextCss;
      })
    );
    return embeddedRules.filter(Boolean).join('\n');
  } catch {
    return '';
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Exports a DOM section as a high-DPI PNG without clipping internal scrollable
 * tables, and activates `[data-exporting="true"]` during capture so self-contained
 * brand/protocol/filter watermarks and full publication columns render cleanly.
 */
export async function exportElementAsPng(
  element: HTMLElement | null,
  filename: string,
  backgroundColor?: string
): Promise<string> {
  if (!element) {
    throw new Error('未找到可导出的视图容器，请刷新页面后重试。');
  }

  const scrollContainers = Array.from(
    element.querySelectorAll<HTMLElement>('.overflow-x-auto, .overflow-x-hidden, .overflow-hidden')
  );

  const savedElementStyle = {
    width: element.style.width,
    minWidth: element.style.minWidth,
    maxWidth: element.style.maxWidth,
    overflow: element.style.overflow,
    padding: element.style.padding,
  };

  const savedChildStyles = scrollContainers.map((el) => ({
    el,
    overflowX: el.style.overflowX,
    overflow: el.style.overflow,
    width: el.style.width,
  }));

  try {
    const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    element.setAttribute('data-exporting', 'true');

    // First expand to desktop publication minimum width so `.f-export-col` full columns lay out naturally
    element.style.width = `${Math.max(element.offsetWidth, 1180)}px`;
    element.style.minWidth = `${Math.max(element.offsetWidth, 1180)}px`;
    element.style.maxWidth = 'none';
    element.style.overflow = 'visible';
    element.style.padding = '24px';

    for (const item of savedChildStyles) {
      item.el.style.overflowX = 'visible';
      item.el.style.overflow = 'visible';
    }

    // Allow full-column export layout & watermark header to settle before measuring final scrollWidth
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    let requiredWidth = Math.max(element.offsetWidth, 1180);
    for (const sc of scrollContainers) {
      if (sc.scrollWidth > sc.clientWidth + 2) {
        requiredWidth = Math.max(requiredWidth, sc.scrollWidth + 64);
      }
    }
    if (requiredWidth > element.offsetWidth) {
      element.style.width = `${requiredWidth}px`;
      element.style.minWidth = `${requiredWidth}px`;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    const fontEmbedCSS = await buildSubsetFontEmbedCSS(element);

    const dataUrl = await toPng(element, {
      cacheBust: false,
      pixelRatio: 2.5,
      fontEmbedCSS,
      width: element.scrollWidth,
      height: element.scrollHeight,
      backgroundColor: backgroundColor ?? '#ffffff',
      filter: (node) => {
        if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
          return false;
        }
        return true;
      },
    });

    if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
      throw new Error('图片渲染返回数据为空，请检查浏览器画布权限后重试。');
    }

    const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();
    element.setAttribute('data-last-export-ms', String(Math.round(tEnd - tStart)));

    const byteString = atob(dataUrl.split(',')[1] ?? '');
    const bytes = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i++) {
      bytes[i] = byteString.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'image/png' });
    const blobUrl = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
    link.href = blobUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return dataUrl;
  } finally {
    element.removeAttribute('data-exporting');
    element.style.width = savedElementStyle.width;
    element.style.minWidth = savedElementStyle.minWidth;
    element.style.maxWidth = savedElementStyle.maxWidth;
    element.style.overflow = savedElementStyle.overflow;
    element.style.padding = savedElementStyle.padding;

    for (const item of savedChildStyles) {
      item.el.style.overflowX = item.overflowX;
      item.el.style.overflow = item.overflow;
      item.el.style.width = item.width;
    }
  }
}

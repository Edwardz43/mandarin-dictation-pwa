/**
 * 階梯式訂正（罰寫 3 遍）手寫筆跡防呆校驗模組
 * 純邏輯實作（無 DOM 依賴），供畫布引擎與 Node 單元測試共用。
 */

export const VALIDATION_THRESHOLDS = Object.freeze({
  char: Object.freeze({
    minStrokes: 1,
    minNormalizedLength: 0.45,
    minNormalizedSpan: 0.12,
    minInkCoverage: 0.008
  }),
  zhuyin: Object.freeze({
    minStrokes: 1,
    minNormalizedLength: 0.28,
    minNormalizedSpan: 0.10,
    minInkCoverage: 0.006
  })
});

/**
 * 計算歸一化筆跡的幾何統計指標
 * @param {Array<Array<{x: number, y: number}>>} strokes - 每個座標為 [0..1] 正規化位置
 * @param {number} width - 畫布 CSS 寬度
 * @param {number} height - 畫布 CSS 高度
 * @param {number|null} inkCoverage - 畫布著墨像素比例 [0..1]
 */
export function computeStrokeMetrics(strokes, width, height, inkCoverage = null) {
  const safeWidth = Math.max(1, Number(width) || 1);
  const safeHeight = Math.max(1, Number(height) || 1);
  const refSize = Math.max(1, Math.min(safeWidth, safeHeight));

  if (!Array.isArray(strokes) || strokes.length === 0) {
    return {
      strokeCount: 0,
      normalizedLength: 0,
      normalizedSpan: 0,
      inkCoverage
    };
  }

  let validStrokeCount = 0;
  let totalPxLength = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const stroke of strokes) {
    if (!Array.isArray(stroke) || stroke.length === 0) continue;
    validStrokeCount += 1;

    for (let i = 0; i < stroke.length; i += 1) {
      const pt = stroke[i];
      const px = (Number(pt?.x) || 0) * safeWidth;
      const py = (Number(pt?.y) || 0) * safeHeight;

      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;

      if (i > 0) {
        const prev = stroke[i - 1];
        const prevPx = (Number(prev?.x) || 0) * safeWidth;
        const prevPy = (Number(prev?.y) || 0) * safeHeight;
        totalPxLength += Math.hypot(px - prevPx, py - prevPy);
      }
    }
  }

  const spanPx = validStrokeCount > 0 ? Math.max(maxX - minX, maxY - minY) : 0;

  return {
    strokeCount: validStrokeCount,
    normalizedLength: totalPxLength / refSize,
    normalizedSpan: spanPx / refSize,
    inkCoverage
  };
}

/**
 * 判斷單一畫布是否達到有效書寫門檻（過濾空白、單點點擊或極微誤觸）
 * @param {{strokeCount: number, normalizedLength: number, normalizedSpan: number, inkCoverage: number|null}} metrics
 * @param {'char'|'zhuyin'} kind
 * @returns {boolean}
 */
export function isCanvasValid(metrics, kind = 'char') {
  if (!metrics) return false;
  const threshold = VALIDATION_THRESHOLDS[kind] || VALIDATION_THRESHOLDS.char;

  if ((metrics.strokeCount || 0) < threshold.minStrokes) return false;
  if ((metrics.normalizedLength || 0) < threshold.minNormalizedLength) return false;
  if ((metrics.normalizedSpan || 0) < threshold.minNormalizedSpan) return false;

  if (metrics.inkCoverage !== null && metrics.inkCoverage !== undefined) {
    if (metrics.inkCoverage < threshold.minInkCoverage) return false;
  }

  return true;
}

/**
 * 彙整訂正視窗所有畫布（標準 3 遍 × 2 格 = 6 格）之完成度校驗結果
 * @param {Array<{kind: 'char'|'zhuyin', metrics: object}>} canvasEntries
 */
export function validateCorrectionCanvases(canvasEntries) {
  if (!Array.isArray(canvasEntries) || canvasEntries.length === 0) {
    return {
      allValid: false,
      validCount: 0,
      totalCount: 0,
      results: []
    };
  }

  const results = canvasEntries.map((entry) =>
    isCanvasValid(entry?.metrics, entry?.kind || 'char')
  );
  const validCount = results.filter(Boolean).length;

  return {
    allValid: validCount === results.length,
    validCount,
    totalCount: results.length,
    results
  };
}

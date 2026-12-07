/**
 * 階梯式訂正（罰寫 3 遍）字元級／注音級防呆校驗模組
 * 支援：
 * - 依據國字標準筆畫數（Hanzi Writer charData 或查表）與筆畫總長檢核
 * - 2D 包圍盒寬高比例與 4×4 空間網格散佈度檢核（防止單角塗鴉）
 * - 第 1、2 遍描紅／淡色提示字形輪廓覆蓋率（Recall / Precision）校驗
 * - 注音符號筆畫數、縱向分佈與聲調區（右側二三四聲／頂部輕聲）位置檢核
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

export const BOPOMOFO_STROKE_COUNTS = Object.freeze({
  ㄅ: 2, ㄆ: 2, ㄇ: 2, ㄈ: 1,
  ㄉ: 2, ㄊ: 2, ㄋ: 1, ㄌ: 2,
  ㄍ: 2, ㄎ: 2, ㄏ: 2,
  ㄐ: 2, ㄑ: 1, ㄒ: 2,
  ㄓ: 3, ㄔ: 3, ㄕ: 3, ㄖ: 4,
  ㄗ: 2, ㄘ: 2, ㄙ: 2,
  ㄧ: 1, ㄨ: 2, ㄩ: 2,
  ㄚ: 3, ㄛ: 2, ㄜ: 2, ㄝ: 2,
  ㄞ: 3, ㄟ: 1, ㄠ: 3, ㄡ: 2,
  ㄢ: 2, ㄣ: 1, ㄤ: 3, ㄥ: 1,
  ㄦ: 2
});

export const SIMPLE_CHAR_STROKE_COUNTS = Object.freeze({
  一: 1, 乙: 1,
  二: 2, 人: 2, 入: 2, 八: 2, 几: 2, 力: 2, 十: 2, 七: 2, 九: 2, 又: 2, 了: 2, 刀: 2,
  三: 3, 上: 3, 下: 3, 大: 3, 小: 3, 口: 3, 山: 3, 川: 3, 土: 3, 工: 3, 女: 3, 子: 3,
  寸: 3, 干: 3, 千: 3, 夕: 3, 才: 3, 久: 3, 己: 3, 已: 3, 之: 3, 弓: 3, 也: 3,
  四: 5, 五: 4, 六: 4, 中: 4, 天: 4, 水: 4, 火: 4, 木: 4, 日: 4, 月: 4, 心: 4, 手: 4
});

/**
 * 從 Hanzi Writer 的 charData 計算標準筆畫數與歸一化筆畫總長度
 * Hanzi Writer 原始座標空間固定為 1024 × 1024
 * @param {{ strokes?: Array, medians?: Array<Array<[number, number]>> }} charData
 */
export function computeHanziExpectedMetrics(charData) {
  if (!charData || !Array.isArray(charData.strokes)) {
    return null;
  }
  const expectedStrokes = charData.strokes.length;
  let totalMedianLength = 0;

  if (Array.isArray(charData.medians)) {
    for (const median of charData.medians) {
      if (!Array.isArray(median) || median.length < 2) continue;
      for (let i = 1; i < median.length; i += 1) {
        const p0 = median[i - 1];
        const p1 = median[i];
        if (!Array.isArray(p0) || !Array.isArray(p1)) continue;
        totalMedianLength += Math.hypot(
          (Number(p1[0]) || 0) - (Number(p0[0]) || 0),
          (Number(p1[1]) || 0) - (Number(p0[1]) || 0)
        );
      }
    }
  }

  return {
    expectedStrokes,
    expectedNormalizedLength: totalMedianLength / 1024
  };
}

/**
 * 建立國字訂正畫布之動態通過標準
 * @param {{ char?: string, expectedStrokes?: number, expectedNormalizedLength?: number, tier?: number }} options
 */
export function buildCharRequirements({
  char = '',
  expectedStrokes = 0,
  expectedNormalizedLength = 0,
  tier = 3
} = {}) {
  const knownSimple = char ? SIMPLE_CHAR_STROKE_COUNTS[char] : 0;
  const targetStrokes =
    expectedStrokes > 0
      ? expectedStrokes
      : knownSimple > 0
      ? knownSimple
      : 6;

  const minStrokes =
    targetStrokes <= 2
      ? targetStrokes
      : Math.max(3, Math.ceil(targetStrokes * 0.75));

  const minNormalizedLength =
    expectedNormalizedLength > 0
      ? Math.max(0.5, Math.min(5.0, expectedNormalizedLength * 0.5))
      : Math.max(0.5, Math.min(4.2, targetStrokes * 0.3));

  const isSingleStrokeChar = targetStrokes <= 1;
  const minBboxWidth = isSingleStrokeChar ? 0 : targetStrokes <= 4 ? 0.28 : 0.36;
  const minBboxHeight = isSingleStrokeChar ? 0 : targetStrokes <= 4 ? 0.28 : 0.36;
  const minMaxSpan = isSingleStrokeChar ? 0.38 : 0.36;

  const minGridCells = isSingleStrokeChar
    ? 2
    : Math.min(8, Math.max(3, Math.ceil(targetStrokes * 0.45)));

  const minInkCoverage = Math.min(0.055, Math.max(0.014, targetStrokes * 0.004));

  const minTemplateRecall = tier === 1 ? 0.48 : tier === 2 ? 0.36 : 0;
  const minInkPrecision = tier === 1 ? 0.38 : tier === 2 ? 0.30 : 0;

  return {
    kind: 'char',
    char,
    tier,
    targetStrokes,
    minStrokes,
    minNormalizedLength,
    minNormalizedSpan: minMaxSpan,
    minBboxWidth,
    minBboxHeight,
    minGridCells,
    minInkCoverage,
    minTemplateRecall,
    minInkPrecision
  };
}

/**
 * 建立直式注音訂正畫布之動態通過標準
 * @param {{ zhuyin?: string[], tone?: string }} options
 */
export function buildZhuyinRequirements({ zhuyin = [], tone = '' } = {}) {
  const symbols = Array.isArray(zhuyin) ? zhuyin.filter(Boolean) : [];
  const cleanTone = typeof tone === 'string' ? tone.trim() : '';
  const hasTone =
    cleanTone === 'ˊ' || cleanTone === 'ˇ' || cleanTone === 'ˋ' || cleanTone === '˙';

  let expectedStrokes = 0;
  for (const sym of symbols) {
    expectedStrokes += BOPOMOFO_STROKE_COUNTS[sym] || 2;
  }
  if (hasTone) {
    expectedStrokes += 1;
  }
  expectedStrokes = Math.max(1, expectedStrokes);

  const expectedParts = Math.max(1, symbols.length + (hasTone ? 1 : 0));
  const minStrokes = Math.max(
    1,
    Math.max(expectedParts, Math.ceil(expectedStrokes * 0.72))
  );

  const minNormalizedLength = Math.max(
    0.32,
    Math.min(3.2, expectedStrokes * 0.30)
  );
  const minBboxHeightRatio =
    symbols.length >= 3 ? 0.46 : symbols.length === 2 ? 0.30 : 0.12;
  const minInkCoverage = Math.min(0.04, Math.max(0.01, expectedStrokes * 0.004));

  return {
    kind: 'zhuyin',
    expectedStrokes,
    minStrokes,
    minNormalizedLength,
    minNormalizedSpan: 0.14,
    minBboxHeightRatio,
    minInkCoverage,
    requireSideTone: cleanTone === 'ˊ' || cleanTone === 'ˇ' || cleanTone === 'ˋ',
    requireTopTone: cleanTone === '˙'
  };
}

/**
 * 計算歸一化筆跡的幾何、空間網格分佈與樣板對齊指標
 * @param {Array<Array<{x: number, y: number}>>} strokes
 * @param {number} width
 * @param {number} height
 * @param {number|null} inkCoverage
 * @param {{ recall: number, precision: number }|null} templateMatch
 */
export function computeStrokeMetrics(
  strokes,
  width,
  height,
  inkCoverage = null,
  templateMatch = null
) {
  const safeWidth = Math.max(1, Number(width) || 1);
  const safeHeight = Math.max(1, Number(height) || 1);
  const refSize = Math.max(1, Math.min(safeWidth, safeHeight));

  if (!Array.isArray(strokes) || strokes.length === 0) {
    return {
      strokeCount: 0,
      effectiveStrokeCount: 0,
      normalizedLength: 0,
      normalizedSpan: 0,
      bboxWidthRatio: 0,
      bboxHeightRatio: 0,
      gridCellsCount: 0,
      maxXRatio: 0,
      minYRatio: 1,
      inkCoverage,
      templateMatch
    };
  }

  let validStrokeCount = 0;
  let effectiveStrokeCount = 0;
  let totalPxLength = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxXRatio = 0;
  let minYRatio = 1;
  const occupiedCells = new Set();

  const markCell = (nx, ny) => {
    const cx = Math.max(0, Math.min(3, Math.floor(nx * 4)));
    const cy = Math.max(0, Math.min(3, Math.floor(ny * 4)));
    occupiedCells.add(`${cx},${cy}`);
  };

  for (const stroke of strokes) {
    if (!Array.isArray(stroke) || stroke.length === 0) continue;
    validStrokeCount += 1;

    let strokePxLen = 0;
    for (let i = 0; i < stroke.length; i += 1) {
      const pt = stroke[i];
      const nx = Math.max(0, Math.min(1, Number(pt?.x) || 0));
      const ny = Math.max(0, Math.min(1, Number(pt?.y) || 0));
      const px = nx * safeWidth;
      const py = ny * safeHeight;

      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (nx > maxXRatio) maxXRatio = nx;
      if (ny < minYRatio) minYRatio = ny;

      markCell(nx, ny);

      if (i > 0) {
        const prev = stroke[i - 1];
        const prevNx = Math.max(0, Math.min(1, Number(prev?.x) || 0));
        const prevNy = Math.max(0, Math.min(1, Number(prev?.y) || 0));
        const prevPx = prevNx * safeWidth;
        const prevPy = prevNy * safeHeight;
        const segPx = Math.hypot(px - prevPx, py - prevPy);
        strokePxLen += segPx;
        totalPxLength += segPx;

        // 沿著線段內插格點，確保一筆長橫／直畫能記錄通過的所有網格
        const steps = Math.max(
          1,
          Math.ceil(Math.hypot((nx - prevNx) * 4, (ny - prevNy) * 4) * 3)
        );
        for (let s = 1; s < steps; s += 1) {
          const t = s / steps;
          markCell(prevNx + (nx - prevNx) * t, prevNy + (ny - prevNy) * t);
        }
      }
    }

    if (strokePxLen >= 0.03 * refSize) {
      effectiveStrokeCount += 1;
    }
  }

  const bboxWidthPx = validStrokeCount > 0 ? maxX - minX : 0;
  const bboxHeightPx = validStrokeCount > 0 ? maxY - minY : 0;
  const spanPx = Math.max(bboxWidthPx, bboxHeightPx);

  return {
    strokeCount: validStrokeCount,
    effectiveStrokeCount,
    normalizedLength: totalPxLength / refSize,
    normalizedSpan: spanPx / refSize,
    bboxWidthRatio: bboxWidthPx / safeWidth,
    bboxHeightRatio: bboxHeightPx / safeHeight,
    gridCellsCount: occupiedCells.size,
    maxXRatio,
    minYRatio,
    inkCoverage,
    templateMatch
  };
}

/**
 * 評估單一畫布並回傳詳細通過與否及原因
 * @param {object} metrics
 * @param {'char'|'zhuyin'} kind
 * @param {object|null} requirements
 * @returns {{ valid: boolean, reason: string }}
 */
export function evaluateCanvasValidation(metrics, kind = 'char', requirements = null) {
  if (!metrics || (metrics.strokeCount || 0) === 0) {
    return { valid: false, reason: '待書寫' };
  }

  // 未提供動態規格時維持相容基礎檢核
  if (!requirements) {
    const threshold = VALIDATION_THRESHOLDS[kind] || VALIDATION_THRESHOLDS.char;
    if ((metrics.strokeCount || 0) < threshold.minStrokes) {
      return { valid: false, reason: '待書寫' };
    }
    if ((metrics.normalizedLength || 0) < threshold.minNormalizedLength) {
      return { valid: false, reason: '筆畫太短' };
    }
    if ((metrics.normalizedSpan || 0) < threshold.minNormalizedSpan) {
      return { valid: false, reason: '字形過小' };
    }
    if (
      metrics.inkCoverage !== null &&
      metrics.inkCoverage !== undefined &&
      metrics.inkCoverage < threshold.minInkCoverage
    ) {
      return { valid: false, reason: '墨跡不足' };
    }
    return { valid: true, reason: '已達標' };
  }

  if (kind === 'zhuyin') {
    const actualStrokes = metrics.strokeCount || 0;
    if (actualStrokes < (requirements.minStrokes || 1)) {
      return {
        valid: false,
        reason: `筆畫不足（${actualStrokes}/${requirements.minStrokes} 筆）`
      };
    }
    if (requirements.requireSideTone && (metrics.maxXRatio ?? 0) < 0.56) {
      return { valid: false, reason: '記得寫右側聲調' };
    }
    if (requirements.requireTopTone && (metrics.minYRatio ?? 1) > 0.30) {
      return { valid: false, reason: '記得寫頂部輕聲點' };
    }
    if (
      (metrics.normalizedLength || 0) < (requirements.minNormalizedLength || 0) ||
      (metrics.normalizedSpan || 0) < (requirements.minNormalizedSpan || 0) ||
      (metrics.bboxHeightRatio || 0) < (requirements.minBboxHeightRatio || 0)
    ) {
      return { valid: false, reason: '注音不夠完整' };
    }
    if (
      metrics.inkCoverage !== null &&
      metrics.inkCoverage !== undefined &&
      metrics.inkCoverage < (requirements.minInkCoverage || 0)
    ) {
      return { valid: false, reason: '注音不夠完整' };
    }
    return { valid: true, reason: '已達標' };
  }

  // 國字畫布嚴格檢核
  const actualStrokes =
    (requirements.minStrokes || 1) > 1
      ? metrics.effectiveStrokeCount ?? metrics.strokeCount ?? 0
      : metrics.strokeCount || 0;

  if (actualStrokes < (requirements.minStrokes || 1)) {
    return {
      valid: false,
      reason: `筆畫不足（${actualStrokes}/${requirements.minStrokes} 筆）`
    };
  }

  if (
    (metrics.normalizedLength || 0) < (requirements.minNormalizedLength || 0) ||
    (metrics.normalizedSpan || 0) < (requirements.minNormalizedSpan || 0) ||
    (metrics.bboxWidthRatio || 0) < (requirements.minBboxWidth || 0) ||
    (metrics.bboxHeightRatio || 0) < (requirements.minBboxHeight || 0) ||
    (metrics.gridCellsCount || 0) < (requirements.minGridCells || 0)
  ) {
    return { valid: false, reason: '字形不夠完整' };
  }

  if (
    metrics.inkCoverage !== null &&
    metrics.inkCoverage !== undefined &&
    metrics.inkCoverage < (requirements.minInkCoverage || 0)
  ) {
    return { valid: false, reason: '字形不夠完整' };
  }

  if (
    metrics.templateMatch &&
    ((requirements.minTemplateRecall || 0) > 0 || (requirements.minInkPrecision || 0) > 0)
  ) {
    const { recall = 0, precision = 0 } = metrics.templateMatch;
    if (
      recall < (requirements.minTemplateRecall || 0) ||
      precision < (requirements.minInkPrecision || 0)
    ) {
      return { valid: false, reason: '請對準字形描寫' };
    }
  }

  return { valid: true, reason: '已達標' };
}

/**
 * 判斷單一畫布是否達到有效書寫門檻
 * @param {object} metrics
 * @param {'char'|'zhuyin'} kind
 * @param {object|null} requirements
 * @returns {boolean}
 */
export function isCanvasValid(metrics, kind = 'char', requirements = null) {
  return evaluateCanvasValidation(metrics, kind, requirements).valid;
}

/**
 * 彙整訂正視窗所有畫布（標準 3 遍 × 2 格 = 6 格）之完成度校驗結果
 * @param {Array<{kind: 'char'|'zhuyin', metrics: object, requirements?: object|null}>} canvasEntries
 */
export function validateCorrectionCanvases(canvasEntries) {
  if (!Array.isArray(canvasEntries) || canvasEntries.length === 0) {
    return {
      allValid: false,
      validCount: 0,
      totalCount: 0,
      results: [],
      evaluations: []
    };
  }

  const evaluations = canvasEntries.map((entry) =>
    evaluateCanvasValidation(
      entry?.metrics,
      entry?.kind || 'char',
      entry?.requirements || null
    )
  );
  const results = evaluations.map((ev) => ev.valid);
  const validCount = results.filter(Boolean).length;

  return {
    allValid: validCount === results.length,
    validCount,
    totalCount: results.length,
    results,
    evaluations
  };
}

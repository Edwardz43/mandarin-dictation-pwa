/**
 * 繁體中文直式注音 HTML 渲染工具
 * 支援：
 * - 一聲（無聲調記號）
 * - 二聲 ˊ / 三聲 ˇ / 四聲 ˋ（標示於注音符號右側）
 * - 輕聲 ˙（標示於注音符號頂部正上方）
 */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/**
 * 跳脫 HTML 特殊字元
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

/**
 * 產生直式注音排版 HTML
 * @param {string[]} zhuyinArray
 * @param {string} tone
 * @returns {string}
 */
export function renderZhuyinHTML(zhuyinArray, tone = '') {
  const symbols = Array.isArray(zhuyinArray) ? zhuyinArray.filter(Boolean) : [];
  const cleanTone = typeof tone === 'string' ? tone.trim() : '';
  const isNeutralTone = cleanTone === '˙';
  const hasSideTone = cleanTone === 'ˊ' || cleanTone === 'ˇ' || cleanTone === 'ˋ';

  const topToneHtml = isNeutralTone
    ? '<span class="zy-tone-top" aria-label="輕聲">˙</span>'
    : '';

  const symbolsHtml = symbols
    .map((sym) => `<span class="zy-symbol">${escapeHtml(sym)}</span>`)
    .join('');

  const sideToneHtml = hasSideTone
    ? `<span class="zy-tone-side" aria-label="聲調">${escapeHtml(cleanTone)}</span>`
    : '';

  return `<span class="zy-stack${isNeutralTone ? ' has-top-tone' : ''}${hasSideTone ? ' has-side-tone' : ''}">${topToneHtml}<span class="zy-body"><span class="zy-symbols">${symbolsHtml}</span>${sideToneHtml}</span></span>`;
}

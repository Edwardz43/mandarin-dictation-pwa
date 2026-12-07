/**
 * 教育部線上辭典連結產生器（AC-04：中文字元皆須經過 encodeURIComponent 編碼）
 */

const REVISED_DICT_BASE = 'https://dict.revised.moe.edu.tw/search.jsp?md=1&word=';
const MINI_DICT_BASE = 'https://dict.mini.moe.edu.tw/Search?word=';

/**
 * 取得教育部《重編國語辭典修訂本》詞彙查詢網址
 * @param {string} word
 * @returns {string}
 */
export function getRevisedDictUrl(word) {
  if (typeof word !== 'string') return '';
  const normalized = word.trim();
  if (!normalized) return '';
  return `${REVISED_DICT_BASE}${encodeURIComponent(normalized)}`;
}

/**
 * 取得教育部《國語小字典》單字筆順查詢網址
 * @param {string} char
 * @returns {string}
 */
export function getMiniDictUrl(char) {
  if (typeof char !== 'string') return '';
  const normalized = char.trim();
  if (!normalized) return '';
  return `${MINI_DICT_BASE}${encodeURIComponent(normalized)}`;
}

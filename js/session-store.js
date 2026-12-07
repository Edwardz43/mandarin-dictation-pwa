/**
 * 練習進度暫存與每日練習日誌（practice_logs）持久化模組
 * 確保跳轉教育部辭典或重新整理頁面後，作答與訂正進度不遺失（AC-04）
 */

export const SESSION_STORAGE_KEY = 'mandarin_dictation_session_v1';
export const PRACTICE_LOGS_KEY = 'mandarin_dictation_practice_logs_v1';

/**
 * 儲存目前練習階段快照至 localStorage
 * @param {object} state
 * @param {Storage} storage
 */
export function saveSessionState(state, storage = globalThis.localStorage) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * 讀取先前暫存的練習進度
 * @param {Storage} storage
 * @returns {object|null}
 */
export function loadSessionState(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.words) || parsed.words.length === 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * 清除目前練習階段暫存
 * @param {Storage} storage
 */
export function clearSessionState(storage = globalThis.localStorage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * 格式化帶台北時區 (+08:00) 或本地日期資訊的 practice_log
 * 嚴格對齊 docs/SPEC.md §3.3 practice_logs JSON Schema
 */
export function buildPracticeLog({ startedAt, completedAt = new Date(), items = [] }) {
  const startDate = startedAt ? new Date(startedAt) : new Date();
  const endDate = completedAt instanceof Date ? completedAt : new Date(completedAt);

  const pad2 = (n) => String(n).padStart(2, '0');
  const y = endDate.getFullYear();
  const m = pad2(endDate.getMonth() + 1);
  const d = pad2(endDate.getDate());
  const hh = pad2(endDate.getHours());
  const mm = pad2(endDate.getMinutes());
  const ss = pad2(endDate.getSeconds());

  const dateStr = `${y}-${m}-${d}`;
  const logId = `log_${y}${m}${d}_${hh}${mm}${ss}`;
  const durationSeconds = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / 1000)
  );
  const totalWords = items.length;
  const correctWords = items.filter((item) => item.isCorrect).length;

  return {
    logId,
    date: dateStr,
    completedAt: endDate.toISOString(),
    durationSeconds,
    totalWords,
    correctWords,
    items: items.map((item) => ({
      vocabId: item.vocabId,
      word: item.word,
      isCorrect: Boolean(item.isCorrect),
      wrongChars: Array.isArray(item.wrongChars)
        ? item.wrongChars.map((wc) => ({
            char: wc.char,
            charError: Boolean(wc.charError),
            zhuyinError: Boolean(wc.zhuyinError),
            correctionCompleted: Boolean(wc.correctionCompleted)
          }))
        : []
    }))
  };
}

/**
 * 讀取本地累積練習日誌
 * @param {Storage} storage
 * @returns {Array<object>}
 */
export function loadPracticeLogs(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') return [];
  try {
    const raw = storage.getItem(PRACTICE_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * 寫入一筆練習日誌至 localStorage
 * @param {object} log
 * @param {Storage} storage
 */
export function appendPracticeLog(log, storage = globalThis.localStorage) {
  if (!storage || typeof storage.setItem !== 'function' || !log) return false;
  try {
    const logs = loadPracticeLogs(storage);
    logs.push(log);
    storage.setItem(PRACTICE_LOGS_KEY, JSON.stringify(logs));
    return true;
  } catch {
    return false;
  }
}

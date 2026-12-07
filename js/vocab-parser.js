/**
 * 家長出題資料標準化與批次／JSON 匯入解析模組（SPEC §3.2）
 */
import { decomposeWord, parseZhuyinString } from './zhuyin-dict.js';

function createDefaultStats() {
  return {
    practicedCount: 0,
    wrongCount: 0,
    charWrongCount: 0,
    zhuyinWrongCount: 0,
    lastPracticedAt: null,
    nextReviewAt: null,
    masteryLevel: 0
  };
}

function generateVocabId() {
  const now = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  const rand = Math.random().toString(36).slice(2, 6);
  return `v_${y}${m}${d}_${Date.now().toString(36)}_${rand}`;
}

const ZHUYIN_ANY_REGEX = /[\u3105-\u312F\u02CA\u02C7\u02CB\u02D9]/g;

/**
 * 檢查提示文字是否洩漏目標生詞（含完整詞語、任一單字或注音符號）
 * @param {string} text
 * @param {string} word
 * @returns {boolean}
 */
export function containsAnswerLeak(text, word) {
  if (typeof text !== 'string' || !text.trim()) return false;
  if (ZHUYIN_ANY_REGEX.test(text)) {
    ZHUYIN_ANY_REGEX.lastIndex = 0;
    return true;
  }
  ZHUYIN_ANY_REGEX.lastIndex = 0;
  const cleanWord = typeof word === 'string' ? word.trim() : '';
  if (!cleanWord) return false;
  if (text.includes(cleanWord)) return true;
  return Array.from(cleanWord).some((ch) => ch.trim() && text.includes(ch));
}

/**
 * 在學生端作答階段將任何洩漏題目國字或注音的提示自動遮蔽
 * @param {string} text
 * @param {string} word
 * @returns {string}
 */
export function maskPromptLeak(text, word) {
  if (typeof text !== 'string' || !text.trim()) return '';
  let out = text.replace(ZHUYIN_ANY_REGEX, '');
  const cleanWord = typeof word === 'string' ? word.trim() : '';
  if (cleanWord) {
    out = out.split(cleanWord).join('＿＿');
    const uniqueChars = Array.from(new Set(Array.from(cleanWord))).filter((ch) => ch.trim());
    for (const ch of uniqueChars) {
      out = out.split(ch).join('＿');
    }
  }
  return out.trim();
}

/**
 * 將任意來源的詞條物件轉換為嚴格符合 docs/SPEC.md §3.2 的詞彙格式
 * @param {object} raw
 * @param {{ defaultSource?: string }} options
 */
export function normalizeVocabEntry(raw, { defaultSource = '未分類' } = {}) {
  const word = typeof raw?.word === 'string' ? raw.word.trim() : '';
  if (!word) {
    throw new Error('生詞內容不可為空');
  }

  const decomposed = decomposeWord(word);
  let chars = [];

  if (Array.isArray(raw?.chars) && raw.chars.length === Array.from(word).length) {
    chars = raw.chars.map((item, idx) => {
      const ch = typeof item?.char === 'string' && item.char.trim()
        ? item.char.trim()[0]
        : decomposed.chars[idx].char;
      let zhuyin = Array.isArray(item?.zhuyin) ? item.zhuyin.filter(Boolean) : [];
      let tone = typeof item?.tone === 'string' ? item.tone.trim() : '';

      if (zhuyin.length === 0 && typeof item?.reading === 'string') {
        const parsed = parseZhuyinString(item.reading);
        zhuyin = parsed.zhuyin;
        tone = parsed.tone;
      }

      if (zhuyin.length === 0 && decomposed.chars[idx]) {
        zhuyin = [...decomposed.chars[idx].zhuyin];
        tone = decomposed.chars[idx].tone;
      }

      return { char: ch, zhuyin, tone };
    });
  } else {
    chars = decomposed.chars.map((c) => ({
      char: c.char,
      zhuyin: [...c.zhuyin],
      tone: c.tone
    }));
  }

  const ttsOverride =
    typeof raw?.ttsOverride === 'string' && raw.ttsOverride.trim()
      ? raw.ttsOverride.trim()
      : decomposed.ttsOverride || word;

  const definition =
    typeof raw?.definition === 'string' ? raw.definition.trim() : '';

  const exampleSentence =
    typeof raw?.exampleSentence === 'string' ? raw.exampleSentence.trim() : '';

  const source =
    typeof raw?.source === 'string' && raw.source.trim()
      ? raw.source.trim()
      : defaultSource;

  const vocabId =
    typeof raw?.vocabId === 'string' && raw.vocabId.trim()
      ? raw.vocabId.trim()
      : generateVocabId();

  const stats = raw?.stats && typeof raw.stats === 'object'
    ? { ...createDefaultStats(), ...raw.stats }
    : createDefaultStats();

  return {
    vocabId,
    word,
    ttsOverride,
    chars,
    definition,
    exampleSentence,
    source,
    createdAt:
      typeof raw?.createdAt === 'string' && raw.createdAt.trim()
        ? raw.createdAt.trim()
        : new Date().toISOString(),
    stats
  };
}

/**
 * 解析家長多詞批次匯入文字（換行分隔，支援 `詞語` 或 `詞語 | 詞義 | 例句`）
 * @param {string} text
 * @param {string} defaultSource
 */
export function parseBatchLines(text, defaultSource = '未分類') {
  if (typeof text !== 'string') return [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const seenWords = new Set();
  const drafts = [];

  for (const line of lines) {
    const parts = line.split(/\s*[|｜\t]\s*/).map((p) => p.trim());
    const word = parts[0];
    if (!word || seenWords.has(word)) continue;
    seenWords.add(word);

    const decomposed = decomposeWord(word);
    drafts.push({
      word: decomposed.word,
      ttsOverride: decomposed.ttsOverride || decomposed.word,
      chars: decomposed.chars,
      definition: parts[1] || '',
      exampleSentence: parts[2] || '',
      source: defaultSource || '未分類'
    });
  }

  return drafts;
}

/**
 * 解析家長貼上之單元結構化 JSON（支援陣列、`{ source, words }` 或單一物件）
 * @param {string} jsonText
 * @param {string} defaultSource
 */
export function parseJsonImport(jsonText, defaultSource = '未分類') {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, items: [], error: '請先貼上 JSON 內容。' };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, items: [], error: 'JSON 格式錯誤，請檢查括號與引號是否正確。' };
  }

  let containerSource = defaultSource;
  let list = [];

  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    if (typeof parsed.source === 'string' && parsed.source.trim()) {
      containerSource = parsed.source.trim();
    }
    if (Array.isArray(parsed.words)) {
      list = parsed.words;
    } else if (typeof parsed.word === 'string') {
      list = [parsed];
    } else {
      return {
        ok: false,
        items: [],
        error: 'JSON 需為詞庫陣列，或包含 words 陣列 / word 欄位。'
      };
    }
  } else {
    return { ok: false, items: [], error: '不支援的 JSON 結構。' };
  }

  const items = [];
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    try {
      if (typeof entry === 'string') {
        items.push(normalizeVocabEntry({ word: entry }, { defaultSource: containerSource }));
      } else if (entry && typeof entry === 'object') {
        items.push(normalizeVocabEntry(entry, { defaultSource: containerSource }));
      }
    } catch (err) {
      return {
        ok: false,
        items: [],
        error: `第 ${i + 1} 筆資料無法解析：${err.message}`
      };
    }
  }

  if (items.length === 0) {
    return { ok: false, items: [], error: 'JSON 中沒有可匯入的有效生詞。' };
  }

  return { ok: true, items };
}

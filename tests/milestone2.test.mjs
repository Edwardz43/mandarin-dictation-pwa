import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseZhuyinString,
  formatZhuyinString,
  decomposeWord,
  buildTtsOverride,
  lookupCharReadings
} from '../js/zhuyin-dict.js';
import {
  normalizeVocabEntry,
  parseBatchLines,
  parseJsonImport,
  containsAnswerLeak,
  maskPromptLeak
} from '../js/vocab-parser.js';
import {
  validateFamilyId,
  normalizeFamilyId,
  FamilyDataStore,
  DEFAULT_PROFILE
} from '../js/family-store.js';
import {
  DEFAULT_FIREBASE_CONFIG,
  isFirebaseConfigured,
  loadFirebaseConfig,
  saveFirebaseConfig,
  clearFirebaseConfig
} from '../js/firebase-config.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, val) {
      map.set(key, String(val));
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

test('zhuyin-dict parses tones, disambiguates polyphones, and builds ttsOverride', () => {
  // Light tone prefix & suffix
  assert.deepEqual(parseZhuyinString('˙ㄅㄚ'), { zhuyin: ['ㄅ', 'ㄚ'], tone: '˙' });
  assert.deepEqual(parseZhuyinString('ㄅㄚ˙'), { zhuyin: ['ㄅ', 'ㄚ'], tone: '˙' });
  assert.deepEqual(parseZhuyinString('ㄑㄧㄥˊ'), { zhuyin: ['ㄑ', 'ㄧ', 'ㄥ'], tone: 'ˊ' });
  assert.deepEqual(parseZhuyinString('ㄈㄥ'), { zhuyin: ['ㄈ', 'ㄥ'], tone: '' });

  assert.equal(formatZhuyinString(['ㄅ', 'ㄚ'], '˙'), '˙ㄅㄚ');
  assert.equal(formatZhuyinString(['ㄑ', 'ㄧ', 'ㄥ'], 'ˊ'), 'ㄑㄧㄥˊ');

  // Polyphone context disambiguation
  const bank = decomposeWord('銀行');
  assert.equal(bank.chars[1].isPolyphone, true);
  assert.equal(bank.chars[1].selectedReading, 'ㄏㄤˊ');
  assert.equal(bank.ttsOverride, '銀航');

  const happy = decomposeWord('快樂');
  assert.equal(happy.chars[1].selectedReading, 'ㄌㄜˋ');

  const music = decomposeWord('音樂');
  assert.equal(music.chars[1].selectedReading, 'ㄩㄝˋ');
  assert.equal(music.ttsOverride, '音月');

  // Dynamic override recomputation when parent changes polyphone selection
  const customChars = [
    { ...bank.chars[0] },
    {
      ...bank.chars[1],
      selectedReading: 'ㄒㄧㄥˊ',
      ttsChar: undefined
    }
  ];
  assert.equal(buildTtsOverride(customChars), '銀行');
});

test('vocab-parser handles batch lines, pipe metadata, and JSON import', () => {
  const batch = parseBatchLines(
    '銀行\n音樂 | 美妙的聲音。 | 上＿＿課真開心。\n晴朗',
    '三上第五課'
  );
  assert.equal(batch.length, 3);
  assert.equal(batch[0].word, '銀行');
  assert.equal(batch[0].ttsOverride, '銀航');
  assert.equal(batch[0].source, '三上第五課');
  assert.equal(batch[1].definition, '美妙的聲音。');
  assert.equal(batch[1].exampleSentence, '上＿＿課真開心。');

  const jsonRes = parseJsonImport(
    JSON.stringify({
      source: '三上第六課',
      words: [
        { word: '長大', definition: '成長變大。', exampleSentence: '我＿＿要當醫生。' },
        '蝴蝶'
      ]
    })
  );
  assert.equal(jsonRes.ok, true);
  assert.equal(jsonRes.items.length, 2);
  assert.equal(jsonRes.items[0].source, '三上第六課');
  assert.equal(jsonRes.items[0].chars[0].tone, 'ˇ');
  assert.equal(jsonRes.items[1].chars.length, 2);

  const badJson = parseJsonImport('{ invalid json');
  assert.equal(badJson.ok, false);
});

test('anti-leak sanitization and newly fixed Zhuyin entries (測, 計)', () => {
  // Default normalizeVocabEntry with omitted prompts must NOT embed target word
  const blankEntry = normalizeVocabEntry({ word: '測試' });
  assert.equal(blankEntry.definition, '');
  assert.equal(blankEntry.exampleSentence, '');
  assert.equal(blankEntry.chars[0].char, '測');
  assert.deepEqual(blankEntry.chars[0].zhuyin, ['ㄘ', 'ㄜ']);
  assert.equal(blankEntry.chars[0].tone, 'ˋ');
  assert.equal(blankEntry.chars[1].char, '試');
  assert.deepEqual(blankEntry.chars[1].zhuyin, ['ㄕ']);
  assert.equal(blankEntry.chars[1].tone, 'ˋ');

  // Fix typo 計:ㄐ計 -> ㄐㄧˋ
  const jiReadings = lookupCharReadings('計');
  assert.equal(jiReadings[0]?.reading, 'ㄐㄧˋ');

  // Detect and mask leaked full words, single chars, and Zhuyin
  assert.equal(containsAnswerLeak('課本生詞「測試」的聽寫練習。', '測試'), true);
  assert.equal(containsAnswerLeak('這是測驗', '測試'), true);
  assert.equal(containsAnswerLeak('柔和舒適的陽光', '測試'), false);

  const maskedLegacy = maskPromptLeak('課本生詞「測試」的聽寫練習。', '測試');
  assert.equal(maskedLegacy.includes('測'), false);
  assert.equal(maskedLegacy.includes('試'), false);
  assert.equal(maskedLegacy, '課本生詞「＿＿」的聽寫練習。');

  const maskedSingleAndZy = maskPromptLeak('用測跟試以及ㄘㄜˋ來考', '測試');
  assert.equal(maskedSingleAndZy, '用＿跟＿以及來考');
});

test('family-store validates familyId and enforces strict AC-05 data isolation', async () => {
  assert.equal(normalizeFamilyId('  Lin-Family-2026  '), 'lin-family-2026');
  assert.equal(validateFamilyId('lin-family-2026').valid, true);
  assert.equal(validateFamilyId('ab').valid, false);
  assert.equal(validateFamilyId('has space').valid, false);
  assert.equal(validateFamilyId('中文暗號').valid, false);

  const sharedStorage = createMemoryStorage();
  const parentStore = new FamilyDataStore({
    familyId: 'lin-family-2026',
    storage: sharedStorage
  });

  const threeWords = ['銀行', '音樂', '蝴蝶'].map((w, idx) =>
    normalizeVocabEntry({
      vocabId: `v_test_${idx}`,
      word: w,
      source: '三上第五課',
      createdAt: `2026-12-07T10:0${idx}:00+08:00`
    })
  );
  await parentStore.saveVocabulariesBatch(threeWords);

  // Same familyId on another device/store reads all 3 synced words
  const ipadStoreSameFamily = new FamilyDataStore({
    familyId: 'lin-family-2026',
    storage: sharedStorage
  });
  const syncedWords = await ipadStoreSameFamily.listVocabularies();
  assert.equal(syncedWords.length, 3);
  assert.ok(syncedWords.every((v) => v.source === '三上第五課'));

  // Different familyId MUST read 0 words and 0 logs (100% isolated)
  const otherFamilyStore = new FamilyDataStore({
    familyId: 'other-family-999',
    storage: sharedStorage
  });
  assert.deepEqual(await otherFamilyStore.listVocabularies(), []);
  assert.deepEqual(await otherFamilyStore.listPracticeLogs(), []);

  // Profile & practice logs are also isolated
  await parentStore.saveProfile({ pin: '1357', wordsPerRound: 4 });
  assert.equal((await ipadStoreSameFamily.getProfile()).pin, '1357');
  assert.equal((await otherFamilyStore.getProfile()).pin, DEFAULT_PROFILE.pin);

  await parentStore.appendPracticeLog({
    logId: 'log_20261207_100000',
    date: '2026-12-07',
    completedAt: '2026-12-07T10:00:00+08:00',
    durationSeconds: 120,
    totalWords: 3,
    correctWords: 3,
    items: []
  });
  assert.equal((await ipadStoreSameFamily.listPracticeLogs()).length, 1);
  assert.equal((await otherFamilyStore.listPracticeLogs()).length, 0);
});

test('firebase-config detects unconfigured default state and persists overrides', () => {
  assert.equal(isFirebaseConfigured({ apiKey: '', projectId: '' }), false);
  assert.equal(isFirebaseConfigured(DEFAULT_FIREBASE_CONFIG), false);
  assert.equal(DEFAULT_FIREBASE_CONFIG.projectId, '');

  const storage = createMemoryStorage();
  const initial = loadFirebaseConfig(storage);
  assert.equal(isFirebaseConfigured(initial), false);
  assert.equal(initial.projectId, '');

  const badSave = saveFirebaseConfig({ apiKey: '', projectId: '' }, storage);
  assert.equal(badSave.ok, false);

  const goodSave = saveFirebaseConfig(
    {
      apiKey: 'AIzaTestKey123',
      authDomain: 'demo.firebaseapp.com',
      projectId: 'demo-mandarin-pwa',
      appId: '1:123:web:abc'
    },
    storage
  );
  assert.equal(goodSave.ok, true);

  const loaded = loadFirebaseConfig(storage);
  assert.equal(isFirebaseConfigured(loaded), true);
  assert.equal(loaded.projectId, 'demo-mandarin-pwa');

  clearFirebaseConfig(storage);
  const afterClear = loadFirebaseConfig(storage);
  assert.equal(isFirebaseConfigured(afterClear), false);
  assert.equal(afterClear.projectId, '');
});

import test from 'node:test';
import assert from 'node:assert/strict';

import { SAMPLE_VOCABULARIES, selectRoundWords } from '../js/sample-vocab.js';
import { getRevisedDictUrl, getMiniDictUrl } from '../js/dictionary.js';
import {
  resolveSpeechText,
  pickZhTwVoice,
  NORMAL_RATE,
  SLOW_RATE
} from '../js/speech.js';
import { renderZhuyinHTML } from '../js/zhuyin-render.js';
import {
  computeStrokeMetrics,
  isCanvasValid,
  validateCorrectionCanvases
} from '../js/stroke-validator.js';
import {
  saveSessionState,
  loadSessionState,
  clearSessionState,
  buildPracticeLog,
  appendPracticeLog,
  loadPracticeLogs
} from '../js/session-store.js';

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

test('sample-vocab conforms to SPEC §3.2 and hides Zhuyin from prompts', () => {
  assert.ok(SAMPLE_VOCABULARIES.length >= 5);

  const zhuyinRegex = /[\u3105-\u312F\u02CA\u02C7\u02CB\u02D9]/;
  for (const item of SAMPLE_VOCABULARIES) {
    assert.ok(item.vocabId);
    assert.ok(item.word);
    assert.equal(typeof item.ttsOverride, 'string');
    assert.ok(Array.isArray(item.chars) && item.chars.length === item.word.length);
    for (const c of item.chars) {
      assert.ok(c.char);
      assert.ok(Array.isArray(c.zhuyin) && c.zhuyin.length > 0);
      assert.equal(typeof c.tone, 'string');
    }
    assert.ok(!zhuyinRegex.test(item.definition), `Definition leaked Zhuyin in ${item.word}`);
    assert.ok(!zhuyinRegex.test(item.exampleSentence), `Sentence leaked Zhuyin in ${item.word}`);
    assert.ok(item.stats && typeof item.stats.masteryLevel === 'number');
  }

  const bank = SAMPLE_VOCABULARIES.find((v) => v.word === '銀行');
  assert.ok(bank);
  assert.equal(bank.word, '銀行');
  assert.equal(bank.ttsOverride, '銀航');

  const tail = SAMPLE_VOCABULARIES.find((v) => v.word === '尾巴');
  assert.ok(tail);
  assert.equal(tail.chars[1].tone, '˙');

  const round1 = selectRoundWords(SAMPLE_VOCABULARIES, 5, 1);
  assert.equal(round1.length, 5);
  assert.equal(round1[0].word, '晴朗');
  assert.equal(round1[1].word, '銀行');
});

test('dictionary URLs properly encode Chinese characters via encodeURIComponent (AC-04)', () => {
  assert.equal(
    getRevisedDictUrl('晴朗'),
    'https://dict.revised.moe.edu.tw/search.jsp?md=1&word=%E6%99%B4%E6%9C%97'
  );
  assert.equal(
    getRevisedDictUrl('銀行'),
    'https://dict.revised.moe.edu.tw/search.jsp?md=1&word=%E9%8A%80%E8%A1%8C'
  );
  assert.equal(
    getMiniDictUrl('龘'),
    'https://dict.mini.moe.edu.tw/Search?word=%E9%BE%98'
  );
  assert.equal(getRevisedDictUrl('   '), '');
  assert.equal(getMiniDictUrl(null), '');
});

test('speech helper resolves ttsOverride without altering displayed word and selects zh-TW voice (AC-02)', () => {
  assert.equal(NORMAL_RATE, 0.85);
  assert.equal(SLOW_RATE, 0.55);

  const item = { word: '銀行', ttsOverride: '銀航' };
  assert.equal(resolveSpeechText(item), '銀航');
  assert.equal(item.word, '銀行');

  assert.equal(resolveSpeechText({ word: '晴朗', ttsOverride: '' }), '晴朗');

  const picked = pickZhTwVoice([
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Tingting', lang: 'zh-CN' },
    { name: 'Meijia', lang: 'zh-TW' }
  ]);
  assert.equal(picked?.name, 'Meijia');
  assert.equal(picked?.lang, 'zh-TW');
});

test('zhuyin renderer positions light tone on top and 2/3/4 tones on the side', () => {
  const lightHtml = renderZhuyinHTML(['ㄅ', 'ㄚ'], '˙');
  assert.match(lightHtml, /class="zy-tone-top"/);
  assert.doesNotMatch(lightHtml, /class="zy-tone-side"/);

  const secondToneHtml = renderZhuyinHTML(['ㄑ', 'ㄧ', 'ㄥ'], 'ˊ');
  assert.match(secondToneHtml, /class="zy-tone-side"[^>]*>ˊ</);
  assert.doesNotMatch(secondToneHtml, /class="zy-tone-top"/);

  const firstToneHtml = renderZhuyinHTML(['ㄈ', 'ㄥ'], '');
  assert.doesNotMatch(firstToneHtml, /zy-tone-top/);
  assert.doesNotMatch(firstToneHtml, /zy-tone-side/);
});

test('stroke validator blocks empty/dot/tiny-wiggle canvases and accepts real strokes (AC-03)', () => {
  // Empty canvas
  const emptyMetrics = computeStrokeMetrics([], 120, 120, 0);
  assert.equal(isCanvasValid(emptyMetrics, 'char'), false);

  // Single tap / dot
  const dotMetrics = computeStrokeMetrics([[{ x: 0.5, y: 0.5 }]], 120, 120, 0.001);
  assert.equal(isCanvasValid(dotMetrics, 'char'), false);
  assert.equal(isCanvasValid(dotMetrics, 'zhuyin'), false);

  // Tiny 2-pixel wiggle
  const wiggleMetrics = computeStrokeMetrics(
    [[{ x: 0.5, y: 0.5 }, { x: 0.515, y: 0.51 }]],
    120,
    120,
    0.002
  );
  assert.equal(isCanvasValid(wiggleMetrics, 'char'), false);

  // Real simple stroke like 「一」
  const realCharMetrics = computeStrokeMetrics(
    [[{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }]],
    120,
    120,
    0.025
  );
  assert.equal(isCanvasValid(realCharMetrics, 'char'), true);

  // Real simple stroke like 「ㄧ」 in zhuyin box
  const realZyMetrics = computeStrokeMetrics(
    [[{ x: 0.25, y: 0.45 }, { x: 0.75, y: 0.45 }]],
    64,
    120,
    0.02
  );
  assert.equal(isCanvasValid(realZyMetrics, 'zhuyin'), true);

  // 5 of 6 valid must fail; 6 of 6 valid must pass
  const fiveOfSix = [
    { kind: 'char', metrics: realCharMetrics },
    { kind: 'zhuyin', metrics: realZyMetrics },
    { kind: 'char', metrics: realCharMetrics },
    { kind: 'zhuyin', metrics: realZyMetrics },
    { kind: 'char', metrics: realCharMetrics },
    { kind: 'zhuyin', metrics: dotMetrics }
  ];
  const res5 = validateCorrectionCanvases(fiveOfSix);
  assert.equal(res5.allValid, false);
  assert.equal(res5.validCount, 5);
  assert.equal(res5.totalCount, 6);

  const sixOfSix = [...fiveOfSix.slice(0, 5), { kind: 'zhuyin', metrics: realZyMetrics }];
  const res6 = validateCorrectionCanvases(sixOfSix);
  assert.equal(res6.allValid, true);
  assert.equal(res6.validCount, 6);
});

test('session-store preserves state across reload and builds SPEC §3.3 practice_logs', () => {
  const storage = createMemoryStorage();
  const sampleState = {
    roundNumber: 1,
    words: selectRoundWords(SAMPLE_VOCABULARIES, 5, 1),
    currentIndex: 2,
    stage: 'check',
    penOnly: false,
    stage1Strokes: [{ char: [[{ x: 0.2, y: 0.2, p: 0.5 }]], zhuyin: [] }],
    errorMarks: [{ charError: true, zhuyinError: false }, { charError: false, zhuyinError: false }]
  };

  assert.equal(saveSessionState(sampleState, storage), true);
  const loaded = loadSessionState(storage);
  assert.equal(loaded.currentIndex, 2);
  assert.equal(loaded.stage, 'check');
  assert.equal(loaded.penOnly, false);
  assert.equal(loaded.stage1Strokes[0].char[0][0].x, 0.2);

  const log = buildPracticeLog({
    startedAt: '2026-12-06T20:09:00+08:00',
    completedAt: new Date('2026-12-06T20:15:00+08:00'),
    items: [
      {
        vocabId: 'v_20261206_01',
        word: '晴朗',
        isCorrect: false,
        wrongChars: [{ char: '晴', charError: true, zhuyinError: false, correctionCompleted: true }]
      },
      { vocabId: 'v_20261206_02', word: '銀行', isCorrect: true, wrongChars: [] }
    ]
  });

  assert.match(log.logId, /^log_\d{8}_\d{6}$/);
  assert.equal(log.durationSeconds, 360);
  assert.equal(log.totalWords, 2);
  assert.equal(log.correctWords, 1);
  assert.equal(log.items[0].wrongChars[0].correctionCompleted, true);

  assert.equal(appendPracticeLog(log, storage), true);
  assert.equal(loadPracticeLogs(storage).length, 1);

  clearSessionState(storage);
  assert.equal(loadSessionState(storage), null);
});

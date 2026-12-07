/**
 * 內建國小三年級範例詞庫（嚴格遵循 docs/SPEC.md §3.2 JSON Schema）
 * 第一輪（前 5 題）特別涵蓋：
 * 1. 晴朗（規格標準範例）
 * 2. 銀行（AC-02 破音字 ttsOverride: "銀航"）
 * 3. 尾巴（輕聲 "˙" 頂部定位測試）
 * 4. 仔細（AC-02 破音字 ttsOverride: "紫細"）
 * 5. 蝴蝶（多筆畫繁體字筆順動畫測試）
 */
export const SAMPLE_VOCABULARIES = [
  {
    vocabId: 'v_20261206_01',
    word: '晴朗',
    ttsOverride: '晴朗',
    chars: [
      { char: '晴', zhuyin: ['ㄑ', 'ㄧ', 'ㄥ'], tone: 'ˊ' },
      { char: '朗', zhuyin: ['ㄌ', 'ㄤ'], tone: 'ˇ' }
    ],
    definition: '形容天氣很好、沒有烏雲，陽光充足。',
    exampleSentence: '今天天空十分＿＿，很適合去公園放風箏。',
    source: '三上第一課',
    createdAt: '2026-12-06T18:00:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  },
  {
    vocabId: 'v_20261206_02',
    word: '銀行',
    ttsOverride: '銀航',
    chars: [
      { char: '銀', zhuyin: ['ㄧ', 'ㄣ'], tone: 'ˊ' },
      { char: '行', zhuyin: ['ㄏ', 'ㄤ'], tone: 'ˊ' }
    ],
    definition: '辦理存款、匯款和借錢等業務的金融機構。',
    exampleSentence: '爸爸陪我去＿＿把壓歲錢存起來。',
    source: '三上第二課',
    createdAt: '2026-12-06T18:05:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  },
  {
    vocabId: 'v_20261206_03',
    word: '尾巴',
    ttsOverride: '尾巴',
    chars: [
      { char: '尾', zhuyin: ['ㄨ', 'ㄟ'], tone: 'ˇ' },
      { char: '巴', zhuyin: ['ㄅ', 'ㄚ'], tone: '˙' }
    ],
    definition: '動物身體最後端長出來的細長部位。',
    exampleSentence: '小狗看到主人回家，高興地搖著＿＿。',
    source: '三上第一課',
    createdAt: '2026-12-06T18:10:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  },
  {
    vocabId: 'v_20261206_04',
    word: '仔細',
    ttsOverride: '紫細',
    chars: [
      { char: '仔', zhuyin: ['ㄗ'], tone: 'ˇ' },
      { char: '細', zhuyin: ['ㄒ', 'ㄧ'], tone: 'ˋ' }
    ],
    definition: '做事情非常用心、不馬虎。',
    exampleSentence: '寫完國語習作後，要＿＿檢查有沒有寫錯字。',
    source: '三上第三課',
    createdAt: '2026-12-06T18:15:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  },
  {
    vocabId: 'v_20261206_05',
    word: '蝴蝶',
    ttsOverride: '蝴蝶',
    chars: [
      { char: '蝴', zhuyin: ['ㄏ', 'ㄨ'], tone: 'ˊ' },
      { char: '蝶', zhuyin: ['ㄉ', 'ㄧ', 'ㄝ'], tone: 'ˊ' }
    ],
    definition: '有著兩對彩色大翅膀、喜歡在花叢間飛舞的昆蟲。',
    exampleSentence: '春天來了，美麗的＿＿在花園裡翩翩飛舞。',
    source: '三上第四課',
    createdAt: '2026-12-06T18:20:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  },
  {
    vocabId: 'v_20261206_06',
    word: '豐富',
    ttsOverride: '豐富',
    chars: [
      { char: '豐', zhuyin: ['ㄈ', 'ㄥ'], tone: '' },
      { char: '富', zhuyin: ['ㄈ', 'ㄨ'], tone: 'ˋ' }
    ],
    definition: '種類很多、內容非常充足。',
    exampleSentence: '學校圖書館裡的藏書非常＿＿，大家都很喜歡去借書。',
    source: '三上第一課',
    createdAt: '2026-12-06T18:25:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  },
  {
    vocabId: 'v_20261206_07',
    word: '溫暖',
    ttsOverride: '溫暖',
    chars: [
      { char: '溫', zhuyin: ['ㄨ', 'ㄣ'], tone: '' },
      { char: '暖', zhuyin: ['ㄋ', 'ㄨ', 'ㄢ'], tone: 'ˇ' }
    ],
    definition: '柔和舒適、不寒冷，也形容人的心意讓人覺得很貼心。',
    exampleSentence: '冬天的太陽照在身上，感覺十分＿＿。',
    source: '三上第三課',
    createdAt: '2026-12-06T18:30:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  },
  {
    vocabId: 'v_20261206_08',
    word: '勇敢',
    ttsOverride: '勇敢',
    chars: [
      { char: '勇', zhuyin: ['ㄩ', 'ㄥ'], tone: 'ˇ' },
      { char: '敢', zhuyin: ['ㄍ', 'ㄢ'], tone: 'ˇ' }
    ],
    definition: '不怕困難或危險，很有膽量地去面對。',
    exampleSentence: '雖然第一次上台演講有點緊張，他還是＿＿地完成任務。',
    source: '三上第四課',
    createdAt: '2026-12-06T18:35:00+08:00',
    stats: {
      practicedCount: 0,
      wrongCount: 0,
      charWrongCount: 0,
      zhuyinWrongCount: 0,
      lastPracticedAt: null,
      nextReviewAt: null,
      masteryLevel: 0
    }
  }
];

/**
 * 依輪次挑選本輪聽寫題組（每輪預設 5 題）
 * roundNumber = 1 時依序挑選前 5 題以確保預設測試案例一致；後續輪次會輪替題庫。
 */
export function selectRoundWords(vocabList = SAMPLE_VOCABULARIES, count = 5, roundNumber = 1) {
  if (!Array.isArray(vocabList) || vocabList.length === 0) {
    return [];
  }
  const targetCount = Math.min(count, vocabList.length);
  const startOffset = ((Math.max(1, roundNumber) - 1) * targetCount) % vocabList.length;
  const selected = [];
  for (let i = 0; i < targetCount; i += 1) {
    const item = vocabList[(startOffset + i) % vocabList.length];
    selected.push(structuredClone(item));
  }
  return selected;
}

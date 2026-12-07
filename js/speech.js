/**
 * Web Speech API 台灣國語語音朗讀引擎（AC-02）
 * - 正常語速：0.85x，慢速語速：0.55x
 * - 支援 ttsOverride 破音字替代字發音，同時不更動畫面顯示字詞
 * - 針對 iOS Safari 使用者手勢規則：speak() 內同步觸發 speechSynthesis.speak()
 */

export const NORMAL_RATE = 0.85;
export const SLOW_RATE = 0.55;

/**
 * 決定實際交給語音引擎朗讀的文字（優先取 ttsOverride）
 * @param {{ word?: string, ttsOverride?: string }} vocabItem
 * @returns {string}
 */
export function resolveSpeechText(vocabItem) {
  if (!vocabItem || typeof vocabItem !== 'object') return '';
  const override = typeof vocabItem.ttsOverride === 'string' ? vocabItem.ttsOverride.trim() : '';
  if (override) return override;
  return typeof vocabItem.word === 'string' ? vocabItem.word.trim() : '';
}

/**
 * 從瀏覽器可用的語音清單中挑選最適合的 zh-TW 台灣國語語音
 * @param {SpeechSynthesisVoice[]} voices
 * @returns {SpeechSynthesisVoice|null}
 */
export function pickZhTwVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const exactTw = voices.filter((v) => {
    const lang = (v?.lang || '').replace('_', '-').toLowerCase();
    return lang === 'zh-tw' || lang === 'zh-hant-tw';
  });

  if (exactTw.length > 0) {
    const preferred = exactTw.find((v) =>
      /meijia|mei-jia|hsiao|yating|google|臺灣|台灣/i.test(v.name || '')
    );
    return preferred || exactTw[0];
  }

  const prefixTw = voices.find((v) => {
    const lang = (v?.lang || '').replace('_', '-').toLowerCase();
    return lang.startsWith('zh-tw') || lang.startsWith('zh-hant');
  });
  if (prefixTw) return prefixTw;

  const anyZh = voices.find((v) => (v?.lang || '').toLowerCase().startsWith('zh'));
  return anyZh || null;
}

export class SpeechEngine {
  constructor(synth = globalThis.speechSynthesis) {
    this.synth = synth || null;
    this.voices = [];
    this._activeUtterance = null;
    this._onVoicesChanged = () => this.refreshVoices();

    if (this.synth) {
      this.refreshVoices();
      if (typeof this.synth.addEventListener === 'function') {
        this.synth.addEventListener('voiceschanged', this._onVoicesChanged);
      } else {
        this.synth.onvoiceschanged = this._onVoicesChanged;
      }
    }
  }

  isSupported() {
    return Boolean(this.synth && typeof globalThis.SpeechSynthesisUtterance === 'function');
  }

  refreshVoices() {
    if (!this.synth || typeof this.synth.getVoices !== 'function') {
      this.voices = [];
      return this.voices;
    }
    this.voices = this.synth.getVoices() || [];
    return this.voices;
  }

  stop() {
    if (this.synth && typeof this.synth.cancel === 'function') {
      this.synth.cancel();
    }
    this._activeUtterance = null;
  }

  /**
   * 同步觸發語音朗讀（符合 iPadOS Safari 使用者手勢規定）
   * @param {{ word?: string, ttsOverride?: string }} vocabItem
   * @param {'normal'|'slow'} mode
   * @param {{ onStart?: Function, onEnd?: Function, onError?: Function }} callbacks
   * @returns {{ ok: boolean, text: string, rate: number, reason?: string }}
   */
  speak(vocabItem, mode = 'normal', callbacks = {}) {
    const text = resolveSpeechText(vocabItem);
    const rate = mode === 'slow' ? SLOW_RATE : NORMAL_RATE;

    if (!text) {
      callbacks.onError?.('無可朗讀之詞語內容');
      return { ok: false, text: '', rate, reason: 'empty-text' };
    }

    if (!this.isSupported()) {
      callbacks.onError?.('此瀏覽器不支援 Web Speech API 語音朗讀');
      return { ok: false, text, rate, reason: 'unsupported' };
    }

    // 必須在點擊事件堆疊內同步 cancel + speak，不可經過 await
    this.synth.cancel();

    const utterance = new globalThis.SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-TW';
    utterance.rate = rate;
    utterance.pitch = 1.0;

    if (this.voices.length === 0) {
      this.refreshVoices();
    }
    const voice = pickZhTwVoice(this.voices);
    if (voice) {
      utterance.voice = voice;
    }

    utterance.onstart = () => {
      callbacks.onStart?.({ text, rate, voiceName: voice?.name || '' });
    };
    utterance.onend = () => {
      if (this._activeUtterance === utterance) {
        this._activeUtterance = null;
      }
      callbacks.onEnd?.();
    };
    utterance.onerror = (event) => {
      if (this._activeUtterance === utterance) {
        this._activeUtterance = null;
      }
      if (event?.error === 'interrupted' || event?.error === 'canceled') {
        callbacks.onEnd?.();
        return;
      }
      callbacks.onError?.(event?.error || '語音播放失敗');
    };

    // 保留參考避免 iOS Safari 提前 GC 導致 callback 遺失
    this._activeUtterance = utterance;
    this.synth.speak(utterance);

    return { ok: true, text, rate };
  }

  destroy() {
    this.stop();
    if (this.synth && typeof this.synth.removeEventListener === 'function') {
      this.synth.removeEventListener('voiceschanged', this._onVoicesChanged);
    }
  }
}

/**
 * Hanzi Writer v3.5+ 繁體中文標準筆順動畫播放器
 * 含離線／生僻字載入失敗時的標楷體 Fallback 顯示
 */
import { escapeHtml } from './zhuyin-render.js';

export class HanziStrokePlayer {
  constructor() {
    this.writer = null;
    this.container = null;
    this.char = '';
  }

  mount(containerEl, char, { size = 180, onCharDataLoaded = null } = {}) {
    this.destroy();
    if (!containerEl || !char) return;

    this.container = containerEl;
    this.char = char;
    containerEl.innerHTML = '';

    const writerLib = globalThis.HanziWriter;
    if (!writerLib || typeof writerLib.create !== 'function') {
      this._renderFallback(containerEl, char, '筆順動畫庫載入中或目前離線，可先參照標準楷體字形。');
      return;
    }

    const host = document.createElement('div');
    host.className = 'hanzi-writer-target';
    containerEl.appendChild(host);

    try {
      this.writer = writerLib.create(host, char, {
        width: size,
        height: size,
        padding: 10,
        showOutline: true,
        showCharacter: false,
        strokeColor: '#D93829',
        outlineColor: '#D8CFC2',
        radicalColor: '#D93829',
        strokeAnimationSpeed: 1.05,
        delayBetweenStrokes: 260,
        delayBetweenLoops: 1200,
        onLoadCharDataSuccess: (charData) => {
          onCharDataLoaded?.(charData);
        },
        onLoadCharDataError: () => {
          this.writer = null;
          onCharDataLoaded?.(null);
          this._renderFallback(containerEl, char, '筆順資料離線或未收錄，可點擊下方查詢國語小字典。');
        }
      });
      this.writer.loopCharacterAnimation();
    } catch {
      this.writer = null;
      onCharDataLoaded?.(null);
      this._renderFallback(containerEl, char, '筆順動畫目前無法載入，請參照標準字形。');
    }
  }

  replay() {
    if (!this.writer) return;
    if (typeof this.writer.animateCharacter === 'function') {
      this.writer.animateCharacter({
        onComplete: () => {
          this.writer?.loopCharacterAnimation?.();
        }
      });
    }
  }

  _renderFallback(containerEl, char, message) {
    containerEl.innerHTML = `
      <div class="hanzi-fallback">
        <div class="hanzi-fallback-box tianzige-box">
          <span class="hanzi-fallback-char">${escapeHtml(char)}</span>
        </div>
        <p class="hanzi-fallback-note">${escapeHtml(message)}</p>
      </div>
    `;
  }

  destroy() {
    if (this.writer && typeof this.writer.cancelQuiz === 'function') {
      try {
        this.writer.cancelQuiz();
      } catch {
        // Ignore
      }
    }
    this.writer = null;
    if (this.container) {
      this.container.innerHTML = '';
      this.container = null;
    }
  }
}

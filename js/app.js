import { SAMPLE_VOCABULARIES, selectRoundWords } from './sample-vocab.js';
import { getRevisedDictUrl, getMiniDictUrl } from './dictionary.js';
import { SpeechEngine } from './speech.js';
import { HandwritingCanvas } from './canvas-engine.js';
import { validateCorrectionCanvases } from './stroke-validator.js';
import { renderZhuyinHTML, escapeHtml } from './zhuyin-render.js';
import { HanziStrokePlayer } from './hanzi-stroke.js';
import {
  saveSessionState,
  loadSessionState,
  clearSessionState,
  buildPracticeLog,
  appendPracticeLog
} from './session-store.js';

const CORRECTION_TIERS = [
  { tier: 1, title: '第 1 遍：深色描紅', desc: '透明度 22% 結構引導', opacity: '0.22', className: 'guide-tier-1' },
  { tier: 2, title: '第 2 遍：淡色提示', desc: '透明度 8% 淡色輔助', opacity: '0.08', className: 'guide-tier-2' },
  { tier: 3, title: '第 3 遍：空白默寫', desc: '透明度 0% 獨立書寫', opacity: '0', className: 'guide-tier-3' }
];

const TIANZIGE_SVG = `
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <line x1="50" y1="0" x2="50" y2="100" stroke="#CBD5E1" stroke-width="0.9" stroke-dasharray="3 2.5"/>
    <line x1="0" y1="50" x2="100" y2="50" stroke="#CBD5E1" stroke-width="0.9" stroke-dasharray="3 2.5"/>
    <line x1="0" y1="0" x2="100" y2="100" stroke="#E2E8F0" stroke-width="0.7" stroke-dasharray="2.5 3"/>
    <line x1="100" y1="0" x2="0" y2="100" stroke="#E2E8F0" stroke-width="0.7" stroke-dasharray="2.5 3"/>
  </svg>
`;

const ZHUYIN_GRID_SVG = `
  <svg viewBox="0 0 100 200" preserveAspectRatio="none" aria-hidden="true">
    <line x1="72" y1="0" x2="72" y2="200" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="3 3"/>
    <line x1="0" y1="30" x2="72" y2="30" stroke="#E2E8F0" stroke-width="0.8" stroke-dasharray="3 3"/>
    <line x1="0" y1="86" x2="72" y2="86" stroke="#E2E8F0" stroke-width="0.8" stroke-dasharray="3 3"/>
    <line x1="0" y1="143" x2="72" y2="143" stroke="#E2E8F0" stroke-width="0.8" stroke-dasharray="3 3"/>
    <circle cx="36" cy="15" r="3" fill="none" stroke="#CBD5E1" stroke-width="1"/>
  </svg>
`;

class DictationApp {
  constructor() {
    this.promptPane = document.getElementById('prompt-pane');
    this.writingPane = document.getElementById('writing-pane');
    this.pencilToggleBtn = document.getElementById('pencil-mode-toggle');

    this.speech = new SpeechEngine();
    this.strokePlayer = new HanziStrokePlayer();

    this.activeCanvases = [];
    this.correctionCanvasEntries = [];
    this.audioStatusText = '點擊上方按鈕聽取題目發音（支援正常／慢速）';
    this.audioStatusError = false;

    this.state = this._loadOrCreateInitialState();
    this._bindGlobalEvents();
    this._registerServiceWorker();
    this.render();
  }

  _createFreshState(roundNumber = 1, penOnly = true) {
    const words = selectRoundWords(SAMPLE_VOCABULARIES, 5, roundNumber);
    return {
      roundNumber,
      words,
      currentIndex: 0,
      stage: 'answer',
      roundStartTime: new Date().toISOString(),
      penOnly,
      stage1Strokes: [],
      errorMarks: [],
      correctionQueue: [],
      correctionIndex: 0,
      correctionStrokes: {},
      roundResults: [],
      lastSummaryLog: null,
      logSaved: false
    };
  }

  _loadOrCreateInitialState() {
    const saved = loadSessionState();
    if (saved && Array.isArray(saved.words) && saved.words.length > 0) {
      return {
        ...this._createFreshState(saved.roundNumber || 1, saved.penOnly ?? true),
        ...saved
      };
    }
    const fresh = this._createFreshState(1, true);
    saveSessionState(fresh);
    return fresh;
  }

  _bindGlobalEvents() {
    this.pencilToggleBtn?.addEventListener('click', () => {
      this.state.penOnly = !this.state.penOnly;
      this._updatePencilToggleButton();
      for (const entry of this.activeCanvases) {
        entry.instance.setPenOnly(this.state.penOnly);
      }
      this._persist();
    });

    const persistOnHide = () => {
      this._captureCurrentCanvasStrokes();
      this._persist();
    };
    window.addEventListener('pagehide', persistOnHide);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        persistOnHide();
      }
    });
  }

  _registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration errors in unsupported/test contexts
      });
    }
  }

  _persist() {
    saveSessionState(this.state);
  }

  _updatePencilToggleButton() {
    if (!this.pencilToggleBtn) return;
    const isPenOnly = Boolean(this.state.penOnly);
    this.pencilToggleBtn.classList.toggle('is-pen-only', isPenOnly);
    this.pencilToggleBtn.setAttribute('aria-pressed', String(isPenOnly));
    this.pencilToggleBtn.textContent = isPenOnly
      ? '✏️ 僅限 Apple Pencil'
      : '🖱️ 相容測試模式';
  }

  _destroyCanvases() {
    for (const item of this.activeCanvases) {
      item.instance.destroy();
    }
    this.activeCanvases = [];
    this.correctionCanvasEntries = [];
    this.strokePlayer.destroy();
  }

  _captureCurrentCanvasStrokes() {
    if (this.state.stage === 'answer') {
      const vocab = this._currentVocab();
      if (!vocab) return;
      const strokesByChar = vocab.chars.map((_, idx) => {
        const charEntry = this.activeCanvases.find((c) => c.charIndex === idx && c.kind === 'char');
        const zyEntry = this.activeCanvases.find((c) => c.charIndex === idx && c.kind === 'zhuyin');
        return {
          char: charEntry ? charEntry.instance.exportStrokes() : (this.state.stage1Strokes[idx]?.char || []),
          zhuyin: zyEntry ? zyEntry.instance.exportStrokes() : (this.state.stage1Strokes[idx]?.zhuyin || [])
        };
      });
      this.state.stage1Strokes = strokesByChar;
    } else if (this.state.stage === 'correct') {
      const currentTarget = this.state.correctionQueue[this.state.correctionIndex];
      if (!currentTarget) return;
      const key = `${this.state.currentIndex}_${currentTarget.charIndex}`;
      this.state.correctionStrokes[key] = this.correctionCanvasEntries.map((entry) => ({
        tier: entry.tier,
        kind: entry.kind,
        strokes: entry.instance.exportStrokes()
      }));
    }
  }

  _currentVocab() {
    return this.state.words[this.state.currentIndex] || null;
  }

  _ensureErrorMarksForCurrentWord(vocab) {
    if (
      !Array.isArray(this.state.errorMarks) ||
      this.state.errorMarks.length !== vocab.chars.length
    ) {
      this.state.errorMarks = vocab.chars.map(() => ({
        charError: false,
        zhuyinError: false
      }));
    }
  }

  _formatBlankSentence(sentence) {
    const escaped = escapeHtml(sentence || '');
    return escaped.replace(/＿＿+/g, '<span class="blank-slot">＿＿</span>');
  }

  render() {
    this._destroyCanvases();
    this._updatePencilToggleButton();

    if (this.state.stage === 'summary') {
      this._renderSummaryLeftPane();
      this._renderSummaryRightPane();
      return;
    }

    const vocab = this._currentVocab();
    if (!vocab) {
      this.state = this._createFreshState(1, this.state.penOnly);
      this._persist();
      return this.render();
    }

    this._renderPromptPane(vocab);

    if (this.state.stage === 'answer') {
      this._renderStage1Answer(vocab);
    } else if (this.state.stage === 'check') {
      this._renderStage2Check(vocab);
    } else if (this.state.stage === 'correct') {
      this._renderStage3Correction(vocab);
    }
  }

  _renderPromptPane(vocab) {
    const total = this.state.words.length;
    const current = this.state.currentIndex + 1;

    const dotsHtml = this.state.words
      .map((_, i) => {
        const cls =
          i < this.state.currentIndex
            ? 'is-done'
            : i === this.state.currentIndex
            ? 'is-current'
            : '';
        return `<span class="progress-dot ${cls}"></span>`;
      })
      .join('');

    this.promptPane.innerHTML = `
      <div class="prompt-meta">
        <span class="progress-pill">第 ${current} / ${total} 題</span>
        <span class="source-tag">${escapeHtml(vocab.source || '')}</span>
      </div>
      <div class="progress-dots" aria-hidden="true">${dotsHtml}</div>

      <div class="audio-panel">
        <button id="btn-speak-normal" type="button" class="btn-speak-primary">
          🔊 聽題目（正常 0.85x）
        </button>
        <button id="btn-speak-slow" type="button" class="btn-speak-slow">
          🐢 慢速朗讀（0.55x）
        </button>
        <div id="audio-status" class="audio-status${this.audioStatusError ? ' is-error' : ''}" role="status">
          ${escapeHtml(this.audioStatusText)}
        </div>
      </div>

      <div class="hint-card">
        <p class="hint-label">詞語解釋</p>
        <p class="hint-text">${escapeHtml(vocab.definition || '')}</p>
      </div>

      <div class="hint-card">
        <p class="hint-label">造句提示</p>
        <p class="hint-text">${this._formatBlankSentence(vocab.exampleSentence)}</p>
      </div>

      <div class="word-length-note">
        本題共 <strong>${vocab.chars.length}</strong> 個字，請同時寫出「國字」與「注音」
      </div>
    `;

    const bindSpeak = (btnId, mode) => {
      const btn = document.getElementById(btnId);
      btn?.addEventListener('click', () => {
        const statusEl = document.getElementById('audio-status');
        this.speech.speak(vocab, mode, {
          onStart: ({ rate }) => {
            this.audioStatusError = false;
            this.audioStatusText = `正在朗讀題目（${rate}x）...`;
            if (statusEl) {
              statusEl.textContent = this.audioStatusText;
              statusEl.classList.remove('is-error');
            }
          },
          onEnd: () => {
            this.audioStatusError = false;
            this.audioStatusText = '朗讀完成，可再次點擊重聽';
            if (statusEl) {
              statusEl.textContent = this.audioStatusText;
              statusEl.classList.remove('is-error');
            }
          },
          onError: (msg) => {
            this.audioStatusError = true;
            this.audioStatusText = String(msg || '語音播放失敗');
            if (statusEl) {
              statusEl.textContent = this.audioStatusText;
              statusEl.classList.add('is-error');
            }
          }
        });
      });
    };

    bindSpeak('btn-speak-normal', 'normal');
    bindSpeak('btn-speak-slow', 'slow');
  }

  _renderStage1Answer(vocab) {
    const unitsHtml = vocab.chars
      .map(
        (_, idx) => `
        <div class="char-unit-card" data-char-index="${idx}">
          <div class="char-unit-header">
            <span>第 ${idx + 1} 字</span>
            <button type="button" class="btn-mini-clear" data-clear-pair="${idx}">清除這字</button>
          </div>
          <div class="char-zhuyin-pair">
            <div class="writing-surface stage1-char-surface">
              <div class="grid-overlay">${TIANZIGE_SVG}</div>
              <canvas data-stage="1" data-kind="char" data-char-index="${idx}" aria-label="第 ${idx + 1} 個國字手寫格"></canvas>
            </div>
            <div class="writing-surface stage1-zhuyin-surface">
              <div class="grid-overlay">${ZHUYIN_GRID_SVG}</div>
              <canvas data-stage="1" data-kind="zhuyin" data-char-index="${idx}" aria-label="第 ${idx + 1} 個注音手寫格"></canvas>
            </div>
          </div>
        </div>
      `
      )
      .join('');

    this.writingPane.innerHTML = `
      <div class="pane-header">
        <div>
          <h2 class="pane-title">階段一：同步手寫作答（國字＋注音）</h2>
          <p class="pane-subtitle">作答時全面隱藏注音符號，請仔細聽音並寫出完整國字、注音與聲調。</p>
        </div>
        <div class="pane-actions-row">
          <button id="btn-clear-all" type="button" class="btn-secondary">全部清除</button>
        </div>
      </div>

      <div class="writing-stage-body">
        ${unitsHtml}
      </div>

      <div class="pane-footer">
        <span class="validation-summary">提示：書寫完成後點擊右側按鈕核對標準解答</span>
        <button id="btn-to-check" type="button" class="btn-primary">我寫好了，對答案</button>
      </div>
    `;

    // Mount HandwritingCanvas instances and restore strokes
    vocab.chars.forEach((_, idx) => {
      const charCanvas = this.writingPane.querySelector(
        `canvas[data-kind="char"][data-char-index="${idx}"]`
      );
      const zyCanvas = this.writingPane.querySelector(
        `canvas[data-kind="zhuyin"][data-char-index="${idx}"]`
      );

      const savedPair = this.state.stage1Strokes[idx];
      const charEngine = new HandwritingCanvas(charCanvas, {
        kind: 'char',
        penOnly: this.state.penOnly,
        onChange: () => {
          this._captureCurrentCanvasStrokes();
          this._persist();
        }
      });
      if (savedPair?.char) charEngine.importStrokes(savedPair.char);

      const zyEngine = new HandwritingCanvas(zyCanvas, {
        kind: 'zhuyin',
        penOnly: this.state.penOnly,
        onChange: () => {
          this._captureCurrentCanvasStrokes();
          this._persist();
        }
      });
      if (savedPair?.zhuyin) zyEngine.importStrokes(savedPair.zhuyin);

      this.activeCanvases.push(
        { charIndex: idx, kind: 'char', instance: charEngine },
        { charIndex: idx, kind: 'zhuyin', instance: zyEngine }
      );
    });

    this.writingPane.querySelectorAll('[data-clear-pair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-clear-pair'));
        this.activeCanvases
          .filter((c) => c.charIndex === idx)
          .forEach((c) => c.instance.clear());
        this._captureCurrentCanvasStrokes();
        this._persist();
      });
    });

    document.getElementById('btn-clear-all')?.addEventListener('click', () => {
      this.activeCanvases.forEach((c) => c.instance.clear());
      this._captureCurrentCanvasStrokes();
      this._persist();
    });

    document.getElementById('btn-to-check')?.addEventListener('click', () => {
      this._captureCurrentCanvasStrokes();
      this._ensureErrorMarksForCurrentWord(vocab);
      this.state.stage = 'check';
      this._persist();
      this.render();
    });
  }

  _renderStage2Check(vocab) {
    this._ensureErrorMarksForCurrentWord(vocab);

    const revisedUrl = getRevisedDictUrl(vocab.word);
    const cardsHtml = vocab.chars
      .map((charObj, idx) => {
        const mark = this.state.errorMarks[idx];
        const hasErr = mark.charError || mark.zhuyinError;
        const miniUrl = getMiniDictUrl(charObj.char);

        return `
          <div class="check-char-card${hasErr ? ' has-error' : ''}" data-check-card="${idx}">
            <div class="answer-reveal-row">
              <div class="answer-standard">
                <span class="answer-kai-char">${escapeHtml(charObj.char)}</span>
                <span class="answer-zhuyin">${renderZhuyinHTML(charObj.zhuyin, charObj.tone)}</span>
              </div>
              <a class="dict-mini-link" href="${escapeHtml(miniUrl)}" target="_blank" rel="noopener noreferrer">
                🔍 查國語小字典
              </a>
            </div>

            <div class="check-preview-pair">
              <div class="writing-surface is-readonly stage2-char-surface">
                <div class="grid-overlay">${TIANZIGE_SVG}</div>
                <canvas data-stage="2" data-kind="char" data-char-index="${idx}" aria-label="第 ${idx + 1} 個國字作答檢視"></canvas>
              </div>
              <div class="writing-surface is-readonly stage2-zhuyin-surface">
                <div class="grid-overlay">${ZHUYIN_GRID_SVG}</div>
                <canvas data-stage="2" data-kind="zhuyin" data-char-index="${idx}" aria-label="第 ${idx + 1} 個注音作答檢視"></canvas>
              </div>
            </div>

            <div class="error-toggles-row">
              <label class="error-checkbox-label${mark.charError ? ' is-checked' : ''}">
                <input type="checkbox" data-error-type="charError" data-char-index="${idx}" ${mark.charError ? 'checked' : ''}>
                國字錯
              </label>
              <label class="error-checkbox-label${mark.zhuyinError ? ' is-checked' : ''}">
                <input type="checkbox" data-error-type="zhuyinError" data-char-index="${idx}" ${mark.zhuyinError ? 'checked' : ''}>
                注音錯
              </label>
            </div>
          </div>
        `;
      })
      .join('');

    this.writingPane.innerHTML = `
      <div class="pane-header">
        <div>
          <h2 class="pane-title">階段二：對答案與錯字自檢（${escapeHtml(vocab.word)}）</h2>
          <p class="pane-subtitle">請對照上方標準楷體字與直式注音，若有寫錯請勾選「國字錯」或「注音錯」。</p>
        </div>
        <div class="pane-actions-row">
          <a class="dict-link" href="${escapeHtml(revisedUrl)}" target="_blank" rel="noopener noreferrer">
            📖 查重編辭典：${escapeHtml(vocab.word)}
          </a>
        </div>
      </div>

      <div class="check-grid">
        ${cardsHtml}
      </div>

      <div class="pane-footer">
        <button id="btn-back-to-answer" type="button" class="btn-secondary">← 返回修改作答</button>
        <button id="btn-stage2-next" type="button" class="btn-primary"></button>
      </div>
    `;

    // Render read-only student handwriting preview
    vocab.chars.forEach((_, idx) => {
      const charCanvas = this.writingPane.querySelector(
        `canvas[data-kind="char"][data-char-index="${idx}"]`
      );
      const zyCanvas = this.writingPane.querySelector(
        `canvas[data-kind="zhuyin"][data-char-index="${idx}"]`
      );
      const savedPair = this.state.stage1Strokes[idx];

      const charEngine = new HandwritingCanvas(charCanvas, {
        kind: 'char',
        readOnly: true
      });
      if (savedPair?.char) charEngine.importStrokes(savedPair.char);

      const zyEngine = new HandwritingCanvas(zyCanvas, {
        kind: 'zhuyin',
        readOnly: true
      });
      if (savedPair?.zhuyin) zyEngine.importStrokes(savedPair.zhuyin);

      this.activeCanvases.push(
        { charIndex: idx, kind: 'char', instance: charEngine },
        { charIndex: idx, kind: 'zhuyin', instance: zyEngine }
      );
    });

    const refreshNextCta = () => {
      const wrongCount = this.state.errorMarks.filter(
        (m) => m.charError || m.zhuyinError
      ).length;
      const nextBtn = document.getElementById('btn-stage2-next');
      if (!nextBtn) return;

      if (wrongCount > 0) {
        nextBtn.textContent = `✍️ 進入錯字訂正（共 ${wrongCount} 個字）`;
        nextBtn.classList.add('btn-danger-cta');
      } else {
        const isLast = this.state.currentIndex >= this.state.words.length - 1;
        nextBtn.textContent = isLast ? '🎉 全對！查看本輪成績' : '🎉 全對！下一題';
        nextBtn.classList.remove('btn-danger-cta');
      }
    };

    refreshNextCta();

    this.writingPane.querySelectorAll('input[data-error-type]').forEach((checkbox) => {
      checkbox.addEventListener('change', () => {
        const idx = Number(checkbox.getAttribute('data-char-index'));
        const errType = checkbox.getAttribute('data-error-type');
        this.state.errorMarks[idx][errType] = checkbox.checked;

        checkbox.closest('.error-checkbox-label')?.classList.toggle('is-checked', checkbox.checked);
        const card = this.writingPane.querySelector(`[data-check-card="${idx}"]`);
        const mark = this.state.errorMarks[idx];
        card?.classList.toggle('has-error', mark.charError || mark.zhuyinError);

        refreshNextCta();
        this._persist();
      });
    });

    document.getElementById('btn-back-to-answer')?.addEventListener('click', () => {
      this.state.stage = 'answer';
      this._persist();
      this.render();
    });

    document.getElementById('btn-stage2-next')?.addEventListener('click', () => {
      const wrongQueue = [];
      vocab.chars.forEach((charObj, idx) => {
        const mark = this.state.errorMarks[idx];
        if (mark.charError || mark.zhuyinError) {
          wrongQueue.push({
            charIndex: idx,
            char: charObj.char,
            zhuyin: charObj.zhuyin,
            tone: charObj.tone,
            charError: mark.charError,
            zhuyinError: mark.zhuyinError
          });
        }
      });

      if (wrongQueue.length === 0) {
        this._recordWordResult(vocab, []);
        this._advanceToNextWord();
        return;
      }

      this.state.correctionQueue = wrongQueue;
      this.state.correctionIndex = 0;
      this.state.stage = 'correct';
      this._persist();
      this.render();
    });
  }

  _renderStage3Correction(vocab) {
    const queue = this.state.correctionQueue || [];
    const target = queue[this.state.correctionIndex];
    if (!target) {
      this._advanceToNextWord();
      return;
    }

    const miniUrl = getMiniDictUrl(target.char);
    const errorBadgesHtml = [
      target.charError ? '<span class="error-badge">國字錯</span>' : '',
      target.zhuyinError ? '<span class="error-badge">注音錯</span>' : ''
    ]
      .filter(Boolean)
      .join('');

    const tiersHtml = CORRECTION_TIERS.map((tierInfo, tierIdx) => {
      const isBlankTier = tierInfo.opacity === '0';
      const charGuideHtml = isBlankTier
        ? ''
        : `<span class="guide-char-text">${escapeHtml(target.char)}</span>`;
      const zyGuideHtml = isBlankTier
        ? ''
        : renderZhuyinHTML(target.zhuyin, target.tone);

      return `
        <div class="tier-row" data-tier="${tierInfo.tier}">
          <div class="tier-info">
            <span class="tier-title">${escapeHtml(tierInfo.title)}</span>
            <span class="tier-desc">${escapeHtml(tierInfo.desc)}</span>
          </div>
          <div class="tier-boxes">
            <div class="tier-box-item">
              <div class="writing-surface stage3-char-surface">
                <div class="grid-overlay">${TIANZIGE_SVG}</div>
                <div class="guide-layer ${tierInfo.className}" data-guide-opacity="${tierInfo.opacity}" aria-hidden="true">
                  ${charGuideHtml}
                </div>
                <canvas data-stage="3" data-tier="${tierIdx}" data-kind="char" aria-label="${escapeHtml(tierInfo.title)} 國字格"></canvas>
              </div>
              <div class="tier-box-meta">
                <span class="status-chip" data-status-for="${tierIdx}-char">○ 待書寫</span>
                <button type="button" class="btn-mini-clear" data-clear-box="${tierIdx}-char">清除</button>
              </div>
            </div>

            <div class="tier-box-item">
              <div class="writing-surface stage3-zhuyin-surface">
                <div class="grid-overlay">${ZHUYIN_GRID_SVG}</div>
                <div class="guide-layer ${tierInfo.className} guide-zhuyin-wrap" data-guide-opacity="${tierInfo.opacity}" aria-hidden="true">
                  ${zyGuideHtml}
                </div>
                <canvas data-stage="3" data-tier="${tierIdx}" data-kind="zhuyin" aria-label="${escapeHtml(tierInfo.title)} 注音格"></canvas>
              </div>
              <div class="tier-box-meta">
                <span class="status-chip" data-status-for="${tierIdx}-zhuyin">○ 待書寫</span>
                <button type="button" class="btn-mini-clear" data-clear-box="${tierIdx}-zhuyin">清除</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const hasMoreWrongChars = this.state.correctionIndex < queue.length - 1;
    const completeBtnLabel = hasMoreWrongChars
      ? '✅ 完成訂正，下一個錯字 →'
      : '✅ 完成訂正';

    this.writingPane.innerHTML = `
      <div class="pane-header">
        <div>
          <h2 class="pane-title">
            階段三：階梯式罰寫 3 遍（錯字 ${this.state.correctionIndex + 1} / ${queue.length}：「${escapeHtml(target.char)}」）
            <span class="error-badges">${errorBadgesHtml}</span>
          </h2>
          <p class="pane-subtitle">請先觀察左側標準筆順，再依序完成 3 遍「國字＋注音」（共 6 格），全部達標才可完成訂正。</p>
        </div>
      </div>

      <div class="correction-layout">
        <div class="stroke-demo-panel">
          <div id="stroke-demo-container" class="stroke-demo-stage" aria-label="筆順動畫示範"></div>
          <button id="btn-replay-stroke" type="button" class="btn-secondary" style="width:100%;">
            ▶️ 重播筆順
          </button>
          <a class="dict-mini-link" href="${escapeHtml(miniUrl)}" target="_blank" rel="noopener noreferrer">
            🔍 查國語小字典：${escapeHtml(target.char)}
          </a>
        </div>

        <div class="tiers-column">
          ${tiersHtml}
        </div>
      </div>

      <div class="pane-footer">
        <span id="correction-validation-status" class="validation-summary">已完成 0 / 6 格有效書寫</span>
        <button id="complete-correction-btn" type="button" class="btn-primary" disabled>
          ${completeBtnLabel}
        </button>
      </div>
    `;

    // Mount Hanzi Writer stroke player
    const strokeContainer = document.getElementById('stroke-demo-container');
    this.strokePlayer.mount(strokeContainer, target.char, { size: 176 });

    document.getElementById('btn-replay-stroke')?.addEventListener('click', () => {
      this.strokePlayer.replay();
    });

    const storageKey = `${this.state.currentIndex}_${target.charIndex}`;
    const savedTierStrokes = this.state.correctionStrokes[storageKey] || [];

    const updateCorrectionValidation = () => {
      const validation = validateCorrectionCanvases(
        this.correctionCanvasEntries.map((entry) => ({
          kind: entry.kind,
          metrics: entry.instance.getMetrics()
        }))
      );

      this.correctionCanvasEntries.forEach((entry, i) => {
        const passed = validation.results[i];
        const chip = this.writingPane.querySelector(
          `[data-status-for="${entry.tier}-${entry.kind}"]`
        );
        if (chip) {
          chip.textContent = passed ? '✓ 已達標' : '○ 待書寫';
          chip.classList.toggle('is-valid', passed);
        }
      });

      const statusEl = document.getElementById('correction-validation-status');
      const completeBtn = document.getElementById('complete-correction-btn');
      if (statusEl) {
        statusEl.textContent = validation.allValid
          ? '🎉 全部 6 格皆已確實書寫完成！'
          : `已完成 ${validation.validCount} / ${validation.totalCount} 格有效書寫（尚有空格或筆畫不足）`;
        statusEl.classList.toggle('is-ready', validation.allValid);
      }
      if (completeBtn) {
        completeBtn.disabled = !validation.allValid;
      }
    };

    CORRECTION_TIERS.forEach((_, tierIdx) => {
      for (const kind of ['char', 'zhuyin']) {
        const canvasEl = this.writingPane.querySelector(
          `canvas[data-stage="3"][data-tier="${tierIdx}"][data-kind="${kind}"]`
        );
        const engine = new HandwritingCanvas(canvasEl, {
          kind,
          penOnly: this.state.penOnly,
          lineWidth: kind === 'zhuyin' ? 3.0 : 3.8,
          onChange: () => {
            this._captureCurrentCanvasStrokes();
            updateCorrectionValidation();
            this._persist();
          }
        });

        const matchedSaved = savedTierStrokes.find(
          (item) => item.tier === tierIdx && item.kind === kind
        );
        if (matchedSaved?.strokes) {
          engine.importStrokes(matchedSaved.strokes);
        }

        const entry = { tier: tierIdx, kind, instance: engine };
        this.activeCanvases.push(entry);
        this.correctionCanvasEntries.push(entry);
      }
    });

    this.writingPane.querySelectorAll('[data-clear-box]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [tierStr, kind] = btn.getAttribute('data-clear-box').split('-');
        const tierIdx = Number(tierStr);
        const targetEntry = this.correctionCanvasEntries.find(
          (e) => e.tier === tierIdx && e.kind === kind
        );
        targetEntry?.instance.clear();
      });
    });

    // Run initial validation (must keep complete button disabled initially!)
    updateCorrectionValidation();

    document.getElementById('complete-correction-btn')?.addEventListener('click', () => {
      // Double-check validation before proceeding
      const check = validateCorrectionCanvases(
        this.correctionCanvasEntries.map((entry) => ({
          kind: entry.kind,
          metrics: entry.instance.getMetrics()
        }))
      );
      if (!check.allValid) return;

      if (hasMoreWrongChars) {
        this.state.correctionIndex += 1;
        this._persist();
        this.render();
        return;
      }

      const wrongCharsLog = queue.map((item) => ({
        char: item.char,
        charError: item.charError,
        zhuyinError: item.zhuyinError,
        correctionCompleted: true
      }));
      this._recordWordResult(vocab, wrongCharsLog);
      this._advanceToNextWord();
    });
  }

  _recordWordResult(vocab, wrongChars) {
    const existingIdx = this.state.roundResults.findIndex(
      (r) => r.vocabId === vocab.vocabId
    );
    const entry = {
      vocabId: vocab.vocabId,
      word: vocab.word,
      isCorrect: wrongChars.length === 0,
      wrongChars
    };
    if (existingIdx >= 0) {
      this.state.roundResults[existingIdx] = entry;
    } else {
      this.state.roundResults.push(entry);
    }
  }

  _advanceToNextWord() {
    this.state.stage1Strokes = [];
    this.state.errorMarks = [];
    this.state.correctionQueue = [];
    this.state.correctionIndex = 0;

    if (this.state.currentIndex + 1 < this.state.words.length) {
      this.state.currentIndex += 1;
      this.state.stage = 'answer';
      this.audioStatusText = '點擊上方按鈕聽取新題目發音';
      this.audioStatusError = false;
      this._persist();
      this.render();
      return;
    }

    if (!this.state.logSaved) {
      const log = buildPracticeLog({
        startedAt: this.state.roundStartTime,
        completedAt: new Date(),
        items: this.state.roundResults
      });
      appendPracticeLog(log);
      this.state.lastSummaryLog = log;
      this.state.logSaved = true;
    }

    this.state.stage = 'summary';
    this._persist();
    this.render();
  }

  _renderSummaryLeftPane() {
    const log = this.state.lastSummaryLog || buildPracticeLog({
      startedAt: this.state.roundStartTime,
      completedAt: new Date(),
      items: this.state.roundResults
    });

    this.promptPane.innerHTML = `
      <div class="prompt-meta">
        <span class="progress-pill">第 ${this.state.roundNumber} 輪完成</span>
        <span class="source-tag">練習結算</span>
      </div>
      <div class="hint-card">
        <p class="hint-label">本輪表現總覽</p>
        <p class="hint-text">
          太棒了！你已經完成本輪 <strong>${log.totalWords}</strong> 個生詞的聽寫練習，並確實訂正了所有錯字。
        </p>
      </div>
      <div class="word-length-note">
        本輪作答紀錄已儲存於本機（將於 Milestone 2 同步至家長端 Dashboard）。
      </div>
    `;
  }

  _renderSummaryRightPane() {
    const log = this.state.lastSummaryLog || buildPracticeLog({
      startedAt: this.state.roundStartTime,
      completedAt: new Date(),
      items: this.state.roundResults
    });

    const listHtml = log.items
      .map((item) => {
        const badge = item.isCorrect
          ? '<span class="summary-badge-ok">✓ 一次全對</span>'
          : `<span class="summary-badge-corrected">✍️ 已完成罰寫訂正（${item.wrongChars.map((w) => escapeHtml(w.char)).join('、')}）</span>`;
        return `
          <li class="summary-item">
            <span class="summary-word">${escapeHtml(item.word)}</span>
            ${badge}
          </li>
        `;
      })
      .join('');

    this.writingPane.innerHTML = `
      <div class="pane-header">
        <div>
          <h2 class="pane-title">🎉 本輪國語聽寫練習完成！</h2>
          <p class="pane-subtitle">日誌編號：${escapeHtml(log.logId)}｜日期：${escapeHtml(log.date)}</p>
        </div>
      </div>

      <div class="summary-body">
        <div class="summary-stats-row">
          <div class="summary-stat-card">
            <div class="summary-stat-value">${log.correctWords} / ${log.totalWords}</div>
            <div class="summary-stat-label">一次答對題數</div>
          </div>
          <div class="summary-stat-card">
            <div class="summary-stat-value">${Math.round((log.correctWords / Math.max(1, log.totalWords)) * 100)}%</div>
            <div class="summary-stat-label">本輪正確率</div>
          </div>
          <div class="summary-stat-card">
            <div class="summary-stat-value">${log.durationSeconds} 秒</div>
            <div class="summary-stat-label">練習耗時</div>
          </div>
        </div>

        <ul class="summary-list">
          ${listHtml}
        </ul>
      </div>

      <div class="pane-footer">
        <span class="validation-summary is-ready">準備好挑戰下一輪題組了嗎？</span>
        <button id="btn-next-round" type="button" class="btn-primary">🔄 再練一輪</button>
      </div>
    `;

    document.getElementById('btn-next-round')?.addEventListener('click', () => {
      const nextRound = (this.state.roundNumber || 1) + 1;
      clearSessionState();
      this.state = this._createFreshState(nextRound, this.state.penOnly);
      this.audioStatusText = '點擊上方按鈕聽取題目發音（支援正常／慢速）';
      this.audioStatusError = false;
      this._persist();
      this.render();
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.dictationApp = new DictationApp();
});

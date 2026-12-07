/**
 * 家長端響應式出題工作台與家庭／雲端設定視圖（Milestone 2 / AC-05）
 * - 支援單筆新增／編輯（自動注音拆解＋破音字下拉選擇＋ttsOverride 即時調整）
 * - 支援多詞批次匯入（換行或「|」分隔）與單元 JSON 一鍵匯入
 * - 支援 familyId 設定與即時發布至 Firestore／本機隔離後端
 */
import { SAMPLE_VOCABULARIES } from './sample-vocab.js';
import {
  decomposeWord,
  parseZhuyinString,
  formatZhuyinString,
  buildTtsOverride
} from './zhuyin-dict.js';
import {
  normalizeVocabEntry,
  parseBatchLines,
  parseJsonImport,
  containsAnswerLeak
} from './vocab-parser.js';
import { validateFamilyId, DEFAULT_PROFILE } from './family-store.js';
import { isFirebaseConfigured } from './firebase-config.js';
import { renderZhuyinHTML, escapeHtml } from './zhuyin-render.js';

const EXAMPLE_JSON_TEXT = JSON.stringify(
  {
    source: '三上第五課',
    words: [
      {
        word: '音樂',
        definition: '利用樂器或歌聲表現出來的美妙聲音。',
        exampleSentence: '上＿＿課時，老師教大家唱一首新歌。'
      },
      {
        word: '長大',
        definition: '年紀漸漸增加、身體發育成長。',
        exampleSentence: '我＿＿以後想要成為一位太空人。'
      }
    ]
  },
  null,
  2
);

export class ParentView {
  /**
   * @param {{
   *   containerEl: HTMLElement,
   *   speech: object,
   *   getStore: () => import('./family-store.js').FamilyDataStore|null,
   *   getFamilyId: () => string,
   *   getFirebaseConfig: () => object,
   *   onFamilyIdChange: (familyId: string) => Promise<void>,
   *   onFirebaseConfigChange: (config: object|null) => Promise<{ ok: boolean, error?: string }>,
   *   onVocabUpdated: () => Promise<void>,
   *   onExitToStudent: () => void
   * }} options
   */
  constructor(options) {
    this.container = options.containerEl;
    this.speech = options.speech;
    this.getStore = options.getStore;
    this.getFamilyId = options.getFamilyId;
    this.getFirebaseConfig = options.getFirebaseConfig;
    this.onFamilyIdChange = options.onFamilyIdChange;
    this.onFirebaseConfigChange = options.onFirebaseConfigChange;
    this.onVocabUpdated = options.onVocabUpdated;
    this.onExitToStudent = options.onExitToStudent;

    this.activeTab = 'editor';
    this.editorMode = 'single';
    this.editingVocabId = null;
    this.vocabularies = [];
    this.logsCount = 0;
    this.profile = { ...DEFAULT_PROFILE };
    this.unitFilter = 'ALL';
    this.searchQuery = '';
    this.statusBanner = null;

    this.singleDraft = this._emptySingleDraft();
    this.batchSource = '三上第一課';
    this.batchText = '';
    this.batchDrafts = [];
    this.jsonSource = '三上第一課';
    this.jsonText = '';
  }

  _emptySingleDraft(source = '三上第一課') {
    return {
      word: '',
      source,
      ttsOverride: '',
      definition: '',
      exampleSentence: '',
      chars: []
    };
  }

  setStatus(text, isError = false) {
    this.statusBanner = text ? { text, isError } : null;
  }

  async refreshData() {
    const store = this.getStore();
    if (!store) {
      this.vocabularies = [];
      this.logsCount = 0;
      this.profile = { ...DEFAULT_PROFILE };
      return;
    }

    const [vocabs, logs, profile] = await Promise.all([
      store.listVocabularies(),
      store.listPracticeLogs(),
      store.getProfile()
    ]);
    this.vocabularies = vocabs;
    this.logsCount = logs.length;
    this.profile = profile;
  }

  async render() {
    await this.refreshData();
    this._renderDOM();
  }

  _renderDOM() {
    const familyId = this.getFamilyId();
    const store = this.getStore();
    const fbCfg = this.getFirebaseConfig();
    const isCloud = store?.getMode() === 'firestore' && isFirebaseConfigured(fbCfg);
    const syncBadge = isCloud
      ? '<span class="sync-badge is-cloud">☁️ Firebase 雲端同步</span>'
      : '<span class="sync-badge is-local">💾 本機隔離模式</span>';

    this.container.innerHTML = `
      <header class="parent-header">
        <div class="parent-header-left">
          <div class="parent-title-row">
            <img class="brand-icon" src="./assets/icons/icon.svg" alt="" width="28" height="28">
            <h1 class="parent-title">家長出題與管理台</h1>
          </div>
          <div class="parent-badges-row">
            <span class="family-badge">🏠 暗號：<strong>${escapeHtml(familyId || '尚未設定')}</strong></span>
            ${syncBadge}
          </div>
        </div>
        <button id="btn-exit-parent" type="button" class="btn-exit-parent">
          ← 切換學生端
        </button>
      </header>

      <nav class="parent-tabs" aria-label="家長管理分頁">
        <button type="button" class="parent-tab${this.activeTab === 'editor' ? ' is-active' : ''}" data-parent-tab="editor">
          📝 出題工作台
        </button>
        <button type="button" class="parent-tab${this.activeTab === 'settings' ? ' is-active' : ''}" data-parent-tab="settings">
          ⚙️ 家庭與雲端設定
        </button>
        <button type="button" class="parent-tab${this.activeTab === 'dashboard' ? ' is-active' : ''}" data-parent-tab="dashboard">
          📊 成效儀表板（M3）
        </button>
      </nav>

      ${
        this.statusBanner
          ? `<div class="parent-status-banner${this.statusBanner.isError ? ' is-error' : ''}" role="status">${escapeHtml(this.statusBanner.text)}</div>`
          : ''
      }

      <main class="parent-main">
        ${
          this.activeTab === 'editor'
            ? this._renderEditorTab(familyId)
            : this.activeTab === 'settings'
            ? this._renderSettingsTab(familyId, fbCfg)
            : this._renderDashboardPlaceholder()
        }
      </main>
    `;

    this._bindCommonEvents();
    if (this.activeTab === 'editor') {
      this._bindEditorEvents();
    } else if (this.activeTab === 'settings') {
      this._bindSettingsEvents();
    }
  }

  _renderOnboardingCard() {
    return `
      <section class="parent-card onboarding-card">
        <h2 class="parent-card-title">先設定「家庭專屬暗號（familyId）」</h2>
        <p class="parent-card-desc">
          輸入專屬暗號（例如 <code>lin-family-2026</code>）即可將題庫與練習紀錄與其他家庭完全隔離；iPad 學生端輸入相同暗號後就會自動同步題目。
        </p>
        <div class="inline-form-row">
          <input id="onboarding-family-input" type="text" class="parent-input" placeholder="例如：lin-family-2026" autocomplete="off" autocapitalize="none">
          <button id="onboarding-family-save" type="button" class="btn-primary">啟用家庭空間</button>
        </div>
        <div class="quick-fill-row">
          <button id="onboarding-family-example" type="button" class="btn-secondary">填入範例：lin-family-2026</button>
        </div>
      </section>
    `;
  }

  _renderEditorTab(familyId) {
    if (!familyId) {
      return this._renderOnboardingCard();
    }

    const existingSources = Array.from(
      new Set(this.vocabularies.map((v) => v.source).filter(Boolean))
    );
    const defaultSourceOptions = ['三上第一課', '三上第二課', '三上第三課', '三上期中考複習'];
    const quickChips = Array.from(new Set([...existingSources, ...defaultSourceOptions])).slice(0, 6);

    return `
      <section class="parent-card">
        <div class="editor-mode-pills">
          <button type="button" class="editor-pill${this.editorMode === 'single' ? ' is-active' : ''}" data-editor-mode="single">
            ✏️ 單筆新增／編輯
          </button>
          <button type="button" class="editor-pill${this.editorMode === 'batch' ? ' is-active' : ''}" data-editor-mode="batch">
            📋 多詞批次匯入
          </button>
          <button type="button" class="editor-pill${this.editorMode === 'json' ? ' is-active' : ''}" data-editor-mode="json">
            🧩 JSON 一鍵匯入
          </button>
        </div>

        ${
          this.editorMode === 'single'
            ? this._renderSingleEditor(quickChips)
            : this.editorMode === 'batch'
            ? this._renderBatchEditor(quickChips)
            : this._renderJsonEditor(quickChips)
        }
      </section>

      ${this._renderPublishedListSection(existingSources)}
    `;
  }

  _renderSingleCharsMarkup() {
    const draft = this.singleDraft;
    if (!Array.isArray(draft.chars) || draft.chars.length === 0) {
      return '<p class="muted-hint">輸入國語生詞後，系統會自動拆解各字注音與聲調並偵測破音字。</p>';
    }

    return `<div class="zhuyin-char-grid">
      ${draft.chars
        .map((c, idx) => {
          const zyStr = formatZhuyinString(c.zhuyin, c.tone);
          const polySelect =
            c.isPolyphone && Array.isArray(c.readings) && c.readings.length > 1
              ? `<select class="parent-select polyphone-select" data-char-polyphone="${idx}" aria-label="選擇「${escapeHtml(c.char)}」讀音">
                  ${c.readings
                    .map((r) => {
                      const selected = r.reading === zyStr ? 'selected' : '';
                      const note = r.note ? `（${r.note}）` : '';
                      return `<option value="${escapeHtml(r.reading)}" ${selected}>${escapeHtml(r.reading)}${escapeHtml(note)}</option>`;
                    })
                    .join('')}
                </select>`
              : '';

          return `
            <div class="parent-char-card${c.isPolyphone ? ' is-polyphone' : ''}${c.isUnknown ? ' is-unknown' : ''}">
              <div class="parent-char-top">
                <span class="parent-char-kai">${escapeHtml(c.char)}</span>
                <span class="parent-char-zy-preview">${renderZhuyinHTML(c.zhuyin, c.tone)}</span>
              </div>
              ${c.isPolyphone ? '<span class="polyphone-badge">破音字</span>' : ''}
              ${polySelect}
              <label class="field-mini-label">
                注音符號（可手動微調）
                <input type="text" class="parent-input input-compact" data-char-zhuyin="${idx}" value="${escapeHtml(zyStr)}" placeholder="如 ㄏㄤˊ 或 ˙ㄅㄚ">
              </label>
            </div>
          `;
        })
        .join('')}
    </div>`;
  }

  _renderSingleBreakdownOnly() {
    const box = document.getElementById('single-zhuyin-breakdown');
    if (!box) return;
    box.innerHTML = `
      <div class="sub-block-title">智慧注音拆解與破音字校正</div>
      ${this._renderSingleCharsMarkup()}
    `;
    this._bindSingleBreakdownEvents();
  }

  _bindSingleBreakdownEvents() {
    const box = document.getElementById('single-zhuyin-breakdown');
    if (!box) return;
    const ttsInput = document.getElementById('single-tts-input');

    box.querySelectorAll('[data-char-polyphone]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.getAttribute('data-char-polyphone'));
        const charEntry = this.singleDraft.chars[idx];
        if (!charEntry) return;
        const chosen = charEntry.readings.find((r) => r.reading === sel.value);
        if (chosen) {
          charEntry.zhuyin = [...chosen.zhuyin];
          charEntry.tone = chosen.tone;
          charEntry.selectedReading = chosen.reading;
          charEntry.ttsChar = chosen.ttsChar;
          this.singleDraft.ttsOverride = buildTtsOverride(this.singleDraft.chars);
          if (ttsInput) ttsInput.value = this.singleDraft.ttsOverride;
          this._renderSingleBreakdownOnly();
        }
      });
    });

    box.querySelectorAll('[data-char-zhuyin]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.getAttribute('data-char-zhuyin'));
        const charEntry = this.singleDraft.chars[idx];
        if (!charEntry) return;
        const parsed = parseZhuyinString(inp.value);
        charEntry.zhuyin = parsed.zhuyin;
        charEntry.tone = parsed.tone;
        charEntry.selectedReading = formatZhuyinString(parsed.zhuyin, parsed.tone);
        this._renderSingleBreakdownOnly();
      });
    });
  }

  _renderSingleEditor(quickChips) {
    const draft = this.singleDraft;
    const isEditing = Boolean(this.editingVocabId);
    const charsHtml = this._renderSingleCharsMarkup();

    return `
      <form id="single-vocab-form" class="parent-form">
        <div class="form-row-2">
          <label class="field-label">
            課本單元標籤
            <input id="single-source-input" type="text" class="parent-input" value="${escapeHtml(draft.source)}" placeholder="例如：三上第一課" required>
          </label>
          <label class="field-label">
            生詞內容
            <input id="single-word-input" type="text" class="parent-input" value="${escapeHtml(draft.word)}" placeholder="例如：銀行、晴朗、尾巴" maxlength="20" required>
          </label>
        </div>

        <div class="quick-chips-row">
          ${quickChips
            .map(
              (chip) =>
                `<button type="button" class="unit-chip" data-pick-source="single" data-source-val="${escapeHtml(chip)}">${escapeHtml(chip)}</button>`
            )
            .join('')}
        </div>

        <div id="single-zhuyin-breakdown" class="sub-block">
          <div class="sub-block-title">智慧注音拆解與破音字校正</div>
          ${charsHtml}
        </div>

        <div class="sub-block">
          <label class="field-label">
            語音朗讀替代字（ttsOverride，破音字專用；不影響題目畫面顯示）
            <div class="inline-form-row">
              <input id="single-tts-input" type="text" class="parent-input" value="${escapeHtml(draft.ttsOverride || draft.word)}" placeholder="例如：銀行填「銀航」">
              <button id="btn-test-tts" type="button" class="btn-secondary">🔊 試聽</button>
            </div>
          </label>
        </div>

        <label class="field-label">
          詞語白話解釋（學生作答時顯示，選填）
          <input id="single-definition-input" type="text" class="parent-input" value="${escapeHtml(draft.definition)}" placeholder="留空則不顯示文字解釋（純語音聽寫）；勿包含題目字">
          <span id="single-def-leak-warn" class="leak-warn-hint" hidden>⚠️ 內容含題目國字或注音，學生作答時系統會自動遮蔽為「＿＿」防止洩題。</span>
        </label>

        <label class="field-label">
          挖空例句（建議保留 ＿＿ 代表作答位置，選填）
          <div class="inline-form-row">
            <input id="single-sentence-input" type="text" class="parent-input" value="${escapeHtml(draft.exampleSentence)}" placeholder="例如：爸爸陪我去＿＿把壓歲錢存起來。">
            <button id="btn-insert-blank" type="button" class="btn-secondary">插入＿＿</button>
          </div>
          <span id="single-ex-leak-warn" class="leak-warn-hint" hidden>⚠️ 例句含題目國字或注音，學生作答時系統會自動遮蔽為「＿＿」防止洩題。</span>
        </label>

        <div class="form-actions-bar">
          ${
            isEditing
              ? '<button id="btn-cancel-edit" type="button" class="btn-secondary">取消編輯</button>'
              : ''
          }
          <button id="btn-publish-single" type="submit" class="btn-primary">
            ${isEditing ? '☁️ 更新並發布' : '☁️ 儲存並發布'}
          </button>
        </div>
      </form>
    `;
  }

  _renderBatchEditor(quickChips) {
    const previewHtml =
      this.batchDrafts.length > 0
        ? `
          <div class="sub-block">
            <div class="sub-block-title">批次解析預覽（共 ${this.batchDrafts.length} 筆）</div>
            <div class="batch-preview-list">
              ${this.batchDrafts
                .map((item, wIdx) => {
                  const charSummary = item.chars
                    .map((c, cIdx) => {
                      const zyStr = formatZhuyinString(c.zhuyin, c.tone) || '未收錄';
                      if (c.isPolyphone && c.readings?.length > 1) {
                        return `
                          <span class="batch-char-pill is-poly">
                            ${escapeHtml(c.char)}
                            <select class="batch-poly-select" data-batch-poly="${wIdx}-${cIdx}">
                              ${c.readings
                                .map(
                                  (r) =>
                                    `<option value="${escapeHtml(r.reading)}" ${r.reading === zyStr ? 'selected' : ''}>${escapeHtml(r.reading)}</option>`
                                )
                                .join('')}
                            </select>
                          </span>
                        `;
                      }
                      return `<span class="batch-char-pill">${escapeHtml(c.char)}（${escapeHtml(zyStr)}）</span>`;
                    })
                    .join('');
                  const overrideNote =
                    item.ttsOverride && item.ttsOverride !== item.word
                      ? `<span class="override-pill">TTS: ${escapeHtml(item.ttsOverride)}</span>`
                      : '';
                  return `
                    <div class="batch-preview-item">
                      <div class="batch-word-head">
                        <strong class="batch-word-text">${escapeHtml(item.word)}</strong>
                        ${overrideNote}
                      </div>
                      <div class="batch-char-pills">${charSummary}</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
            <div class="form-actions-bar">
              <button id="btn-publish-batch" type="button" class="btn-primary">☁️ 全部儲存並發布（${this.batchDrafts.length} 筆）</button>
            </div>
          </div>
        `
        : '';

    return `
      <div class="parent-form">
        <label class="field-label">
          套用單元標籤
          <input id="batch-source-input" type="text" class="parent-input" value="${escapeHtml(this.batchSource)}" placeholder="例如：三上第五課">
        </label>
        <div class="quick-chips-row">
          ${quickChips
            .map(
              (chip) =>
                `<button type="button" class="unit-chip" data-pick-source="batch" data-source-val="${escapeHtml(chip)}">${escapeHtml(chip)}</button>`
            )
            .join('')}
        </div>
        <label class="field-label">
          批次生詞清單（每行 1 詞，或用 <code>|</code> 分隔「詞語 | 解釋 | 例句」）
          <textarea id="batch-textarea" class="parent-textarea" rows="5" placeholder="音樂 | 利用樂器或歌聲表現出來的美妙聲音。 | 上＿＿課時老師教大家唱歌。&#10;蝴蝶&#10;銀行">${escapeHtml(this.batchText)}</textarea>
        </label>
        <div class="form-actions-bar">
          <button id="btn-parse-batch" type="button" class="btn-secondary">🔍 解析並自動拆解注音</button>
        </div>
        ${previewHtml}
      </div>
    `;
  }

  _renderJsonEditor() {
    return `
      <div class="parent-form">
        <label class="field-label">
          預設單元標籤（若 JSON 內未指定 source 時套用）
          <input id="json-source-input" type="text" class="parent-input" value="${escapeHtml(this.jsonSource)}">
        </label>
        <label class="field-label">
          貼上結構化單元 JSON
          <textarea id="json-textarea" class="parent-textarea code-textarea" rows="8" placeholder='[{"word":"晴朗","definition":"...","exampleSentence":"..."}]'>${escapeHtml(this.jsonText)}</textarea>
        </label>
        <div class="form-actions-bar">
          <button id="btn-fill-json-sample" type="button" class="btn-secondary">填入範例 JSON</button>
          <button id="btn-publish-json" type="button" class="btn-primary">☁️ 匯入並發布 JSON</button>
        </div>
      </div>
    `;
  }

  _renderPublishedListSection(existingSources) {
    const filtered = this.vocabularies.filter((v) => {
      if (this.unitFilter !== 'ALL' && v.source !== this.unitFilter) return false;
      if (this.searchQuery) {
        const q = this.searchQuery.toLowerCase();
        return (
          v.word.toLowerCase().includes(q) ||
          (v.source || '').toLowerCase().includes(q) ||
          (v.definition || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    const listBody =
      this.vocabularies.length === 0
        ? `
          <div class="empty-vocab-box">
            <p>目前此家庭暗號尚無任何已發布生詞。</p>
            <button id="btn-seed-sample-vocab" type="button" class="btn-secondary">
              📥 載入內建 8 筆三年級範例詞庫
            </button>
          </div>
        `
        : filtered.length === 0
        ? '<p class="muted-hint">目前篩選條件下沒有符合的生詞。</p>'
        : `<ul class="vocab-list">
            ${filtered
              .map((v) => {
                const charZyHtml = (v.chars || [])
                  .map(
                    (c) => `
                    <span class="vocab-char-chip">
                      <span class="vocab-char-kai">${escapeHtml(c.char)}</span>
                      <span class="vocab-char-zy">${renderZhuyinHTML(c.zhuyin, c.tone)}</span>
                    </span>
                  `
                  )
                  .join('');
                const overrideBadge =
                  v.ttsOverride && v.ttsOverride !== v.word
                    ? `<span class="override-pill">🔊 發音：${escapeHtml(v.ttsOverride)}</span>`
                    : '';

                return `
                  <li class="vocab-list-item">
                    <div class="vocab-item-main">
                      <div class="vocab-item-top">
                        <span class="source-tag">${escapeHtml(v.source || '未分類')}</span>
                        ${overrideBadge}
                      </div>
                      <div class="vocab-item-chars">${charZyHtml}</div>
                      ${
                        v.definition
                          ? `<p class="vocab-item-def">${escapeHtml(v.definition)}</p>`
                          : ''
                      }
                      ${
                        v.exampleSentence
                          ? `<p class="vocab-item-ex">例：${escapeHtml(v.exampleSentence)}</p>`
                          : ''
                      }
                      ${
                        !v.definition && !v.exampleSentence
                          ? '<p class="vocab-item-def">（純語音聽寫題，作答時不顯示文字提示）</p>'
                          : ''
                      }
                    </div>
                    <div class="vocab-item-actions">
                      <button type="button" class="btn-secondary" data-edit-vocab="${escapeHtml(v.vocabId)}">✏️ 編輯</button>
                      <button type="button" class="btn-mini-danger" data-delete-vocab="${escapeHtml(v.vocabId)}">🗑️ 刪除</button>
                    </div>
                  </li>
                `;
              })
              .join('')}
          </ul>`;

    return `
      <section class="parent-card">
        <div class="vocab-list-header">
          <h2 class="parent-card-title">已發布題庫（共 ${this.vocabularies.length} 筆）</h2>
          <div class="vocab-filters">
            <select id="vocab-unit-filter" class="parent-select" aria-label="篩選課本單元">
              <option value="ALL"${this.unitFilter === 'ALL' ? ' selected' : ''}>全部單元</option>
              ${existingSources
                .map(
                  (src) =>
                    `<option value="${escapeHtml(src)}"${this.unitFilter === src ? ' selected' : ''}>${escapeHtml(src)}</option>`
                )
                .join('')}
            </select>
            <input id="vocab-search-input" type="search" class="parent-input input-compact" value="${escapeHtml(this.searchQuery)}" placeholder="搜尋生詞...">
          </div>
        </div>
        ${listBody}
      </section>
    `;
  }

  _renderSettingsTab(familyId, fbCfg) {
    const fbJsonStr = isFirebaseConfigured(fbCfg)
      ? JSON.stringify(fbCfg, null, 2)
      : '';

    return `
      <section class="parent-card">
        <h2 class="parent-card-title">家庭專屬暗號（Family ID）</h2>
        <p class="parent-card-desc">
          手機家長端與 iPad 學生端輸入相同暗號即可自動隔離並同步題庫；暗號須為 3–40 碼小寫英文、數字、<code>-</code> 或 <code>_</code>。
        </p>
        <div class="inline-form-row">
          <input id="settings-family-input" type="text" class="parent-input" value="${escapeHtml(familyId)}" placeholder="例如：lin-family-2026" autocomplete="off" autocapitalize="none">
          <button id="btn-save-family-id" type="button" class="btn-primary">切換／套用暗號</button>
        </div>
      </section>

      <section class="parent-card">
        <h2 class="parent-card-title">家長鎖與練習偏好</h2>
        <div class="form-row-2">
          <label class="field-label">
            4 位數家長鎖 PIN 碼
            <input id="settings-pin-input" type="text" inputmode="numeric" maxlength="4" class="parent-input" value="${escapeHtml(this.profile.pin || '0000')}">
          </label>
          <label class="field-label">
            每輪聽寫題數（1–10 題）
            <input id="settings-round-size" type="number" min="1" max="10" class="parent-input" value="${escapeHtml(String(this.profile.wordsPerRound || 5))}">
          </label>
        </div>
        <div class="form-actions-bar">
          <button id="btn-save-profile" type="button" class="btn-primary">儲存偏好設定</button>
        </div>
      </section>

      <section class="parent-card">
        <h2 class="parent-card-title">Firebase Firestore 雲端同步設定</h2>
        <p class="parent-card-desc">
          貼上 Firebase Console 網頁應用程式的 <code>firebaseConfig</code> JSON（免費 Spark 方案）；未設定時自動採用本機家庭隔離模式。設定步驟請見 <code>docs/FIREBASE_SETUP.md</code>。
        </p>
        <textarea id="settings-firebase-json" class="parent-textarea code-textarea" rows="7" placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'>${escapeHtml(fbJsonStr)}</textarea>
        <div class="form-actions-bar">
          <button id="btn-clear-firebase" type="button" class="btn-secondary">清除並切回本機模式</button>
          <button id="btn-save-firebase" type="button" class="btn-primary">儲存 Firebase 設定並連線</button>
        </div>
      </section>
    `;
  }

  _renderDashboardPlaceholder() {
    return `
      <section class="parent-card">
        <h2 class="parent-card-title">📊 學習成效 Dashboard（Milestone 3 預覽）</h2>
        <p class="parent-card-desc">
          目前已累積 <strong>${this.logsCount}</strong> 筆練習日誌（<code>practice_logs</code>），與 <strong>${this.vocabularies.length}</strong> 筆家庭生詞。
        </p>
        <p class="parent-card-desc">
          連續練功天數熱力圖、單元熟練度進度條、高頻錯字 Top 10 與「國字 vs. 注音」錯誤維度分析將於 Milestone 3 完整呈現。
        </p>
      </section>
    `;
  }

  _bindCommonEvents() {
    document.getElementById('btn-exit-parent')?.addEventListener('click', () => {
      this.onExitToStudent();
    });

    this.container.querySelectorAll('[data-parent-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.getAttribute('data-parent-tab');
        this.setStatus('');
        this.render();
      });
    });

    document.getElementById('onboarding-family-example')?.addEventListener('click', () => {
      const input = document.getElementById('onboarding-family-input');
      if (input) input.value = 'lin-family-2026';
    });

    document.getElementById('onboarding-family-save')?.addEventListener('click', async () => {
      const val = document.getElementById('onboarding-family-input')?.value || '';
      const check = validateFamilyId(val);
      if (!check.valid) {
        this.setStatus(check.error, true);
        this._renderDOM();
        return;
      }
      await this.onFamilyIdChange(check.familyId);
      this.setStatus(`已啟用家庭空間「${check.familyId}」，現在可以開始出題並發布！`);
      await this.render();
    });
  }

  _bindEditorEvents() {
    this.container.querySelectorAll('[data-editor-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editorMode = btn.getAttribute('data-editor-mode');
        this.setStatus('');
        this._renderDOM();
      });
    });

    this.container.querySelectorAll('[data-pick-source]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-pick-source');
        const val = btn.getAttribute('data-source-val') || '';
        if (target === 'single') {
          this.singleDraft.source = val;
          const el = document.getElementById('single-source-input');
          if (el) el.value = val;
        } else if (target === 'batch') {
          this.batchSource = val;
          const el = document.getElementById('batch-source-input');
          if (el) el.value = val;
        }
      });
    });

    // Single editor events
    const wordInput = document.getElementById('single-word-input');
    const sourceInput = document.getElementById('single-source-input');
    const ttsInput = document.getElementById('single-tts-input');
    const defInput = document.getElementById('single-definition-input');
    const exInput = document.getElementById('single-sentence-input');

    const updateLeakWarnings = () => {
      const currentWord = (this.singleDraft.word || '').trim();
      const defWarn = document.getElementById('single-def-leak-warn');
      const exWarn = document.getElementById('single-ex-leak-warn');
      if (defWarn) {
        defWarn.hidden = !containsAnswerLeak(this.singleDraft.definition, currentWord);
      }
      if (exWarn) {
        exWarn.hidden = !containsAnswerLeak(this.singleDraft.exampleSentence, currentWord);
      }
    };

    sourceInput?.addEventListener('input', () => {
      this.singleDraft.source = sourceInput.value;
    });
    ttsInput?.addEventListener('input', () => {
      this.singleDraft.ttsOverride = ttsInput.value;
    });
    defInput?.addEventListener('input', () => {
      this.singleDraft.definition = defInput.value;
      updateLeakWarnings();
    });
    exInput?.addEventListener('input', () => {
      this.singleDraft.exampleSentence = exInput.value;
      updateLeakWarnings();
    });

    wordInput?.addEventListener('input', () => {
      const nextWord = wordInput.value.trim();
      const decomposed = decomposeWord(nextWord);
      this.singleDraft.word = wordInput.value;
      this.singleDraft.chars = decomposed.chars;
      this.singleDraft.ttsOverride = decomposed.ttsOverride || nextWord;

      if (ttsInput) {
        ttsInput.value = this.singleDraft.ttsOverride;
      }
      this._renderSingleBreakdownOnly();
      updateLeakWarnings();
    });

    updateLeakWarnings();

    this._bindSingleBreakdownEvents();

    document.getElementById('btn-test-tts')?.addEventListener('click', () => {
      const word = (this.singleDraft.word || '').trim();
      const ttsOverride = (document.getElementById('single-tts-input')?.value || word).trim();
      if (!ttsOverride) return;
      this.speech.speak({ word: word || ttsOverride, ttsOverride }, 'normal');
    });

    document.getElementById('btn-insert-blank')?.addEventListener('click', () => {
      if (!exInput) return;
      const start = exInput.selectionStart ?? exInput.value.length;
      const end = exInput.selectionEnd ?? exInput.value.length;
      exInput.value =
        exInput.value.slice(0, start) + '＿＿' + exInput.value.slice(end);
      this.singleDraft.exampleSentence = exInput.value;
      exInput.focus();
    });

    document.getElementById('btn-cancel-edit')?.addEventListener('click', () => {
      this.editingVocabId = null;
      this.singleDraft = this._emptySingleDraft(this.singleDraft.source || '三上第一課');
      this.setStatus('');
      this._renderDOM();
    });

    document.getElementById('single-vocab-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const store = this.getStore();
      if (!store) return;

      const word = (document.getElementById('single-word-input')?.value || '').trim();
      const source = (document.getElementById('single-source-input')?.value || '').trim() || '未分類';
      const ttsOverride = (document.getElementById('single-tts-input')?.value || '').trim() || word;
      const definition = (document.getElementById('single-definition-input')?.value || '').trim();
      const exampleSentence = (document.getElementById('single-sentence-input')?.value || '').trim();

      if (!word) {
        this.setStatus('請輸入生詞內容。', true);
        this._renderDOM();
        return;
      }

      const charsToSave =
        this.singleDraft.chars.length === Array.from(word).length
          ? this.singleDraft.chars.map((c) => ({
              char: c.char,
              zhuyin: c.zhuyin,
              tone: c.tone
            }))
          : decomposeWord(word).chars.map((c) => ({
              char: c.char,
              zhuyin: c.zhuyin,
              tone: c.tone
            }));

      const existing = this.editingVocabId
        ? this.vocabularies.find((v) => v.vocabId === this.editingVocabId)
        : null;

      const normalized = normalizeVocabEntry({
        vocabId: existing?.vocabId,
        createdAt: existing?.createdAt,
        stats: existing?.stats,
        word,
        source,
        ttsOverride,
        chars: charsToSave,
        definition,
        exampleSentence
      });

      await store.saveVocabulary(normalized);
      this.editingVocabId = null;
      this.singleDraft = this._emptySingleDraft(source);
      this.setStatus(`✅ 已儲存並發布生詞「${normalized.word}」（${normalized.source}）！`);
      await this.onVocabUpdated();
      await this.render();
    });

    // Batch editor events
    document.getElementById('batch-source-input')?.addEventListener('input', (e) => {
      this.batchSource = e.target.value;
    });
    document.getElementById('batch-textarea')?.addEventListener('input', (e) => {
      this.batchText = e.target.value;
    });

    document.getElementById('btn-parse-batch')?.addEventListener('click', () => {
      const src = (document.getElementById('batch-source-input')?.value || '').trim() || '未分類';
      const text = document.getElementById('batch-textarea')?.value || '';
      this.batchSource = src;
      this.batchText = text;
      this.batchDrafts = parseBatchLines(text, src);
      if (this.batchDrafts.length === 0) {
        this.setStatus('請先輸入至少一行生詞內容再進行解析。', true);
      } else {
        this.setStatus(`已解析 ${this.batchDrafts.length} 個生詞，確認無誤後即可發布。`);
      }
      this._renderDOM();
    });

    this.container.querySelectorAll('[data-batch-poly]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const [wStr, cStr] = sel.getAttribute('data-batch-poly').split('-');
        const draft = this.batchDrafts[Number(wStr)];
        const charEntry = draft?.chars[Number(cStr)];
        if (!charEntry) return;
        const chosen = charEntry.readings.find((r) => r.reading === sel.value);
        if (chosen) {
          charEntry.zhuyin = [...chosen.zhuyin];
          charEntry.tone = chosen.tone;
          charEntry.selectedReading = chosen.reading;
          charEntry.ttsChar = chosen.ttsChar;
          draft.ttsOverride = buildTtsOverride(draft.chars);
          this._renderDOM();
        }
      });
    });

    document.getElementById('btn-publish-batch')?.addEventListener('click', async () => {
      const store = this.getStore();
      if (!store || this.batchDrafts.length === 0) return;
      const toSave = this.batchDrafts.map((d) =>
        normalizeVocabEntry({
          word: d.word,
          ttsOverride: d.ttsOverride,
          chars: d.chars.map((c) => ({ char: c.char, zhuyin: c.zhuyin, tone: c.tone })),
          definition: d.definition,
          exampleSentence: d.exampleSentence,
          source: d.source || this.batchSource || '未分類'
        })
      );
      await store.saveVocabulariesBatch(toSave);
      this.batchDrafts = [];
      this.batchText = '';
      this.setStatus(`✅ 已批次發布 ${toSave.length} 筆生詞至家庭題庫！`);
      await this.onVocabUpdated();
      await this.render();
    });

    // JSON editor events
    document.getElementById('json-source-input')?.addEventListener('input', (e) => {
      this.jsonSource = e.target.value;
    });
    document.getElementById('json-textarea')?.addEventListener('input', (e) => {
      this.jsonText = e.target.value;
    });

    document.getElementById('btn-fill-json-sample')?.addEventListener('click', () => {
      this.jsonText = EXAMPLE_JSON_TEXT;
      this.jsonSource = '三上第五課';
      this._renderDOM();
    });

    document.getElementById('btn-publish-json')?.addEventListener('click', async () => {
      const store = this.getStore();
      if (!store) return;
      const src = (document.getElementById('json-source-input')?.value || '').trim() || '未分類';
      const rawJson = document.getElementById('json-textarea')?.value || '';
      const result = parseJsonImport(rawJson, src);
      if (!result.ok) {
        this.setStatus(result.error, true);
        this._renderDOM();
        return;
      }
      await store.saveVocabulariesBatch(result.items);
      this.jsonText = '';
      this.setStatus(`✅ 已匯入並發布 ${result.items.length} 筆 JSON 生詞！`);
      await this.onVocabUpdated();
      await this.render();
    });

    // Published list filters & actions
    document.getElementById('vocab-unit-filter')?.addEventListener('change', (e) => {
      this.unitFilter = e.target.value;
      this._renderDOM();
    });

    document.getElementById('vocab-search-input')?.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      this._renderDOM();
      const restored = document.getElementById('vocab-search-input');
      if (restored) {
        restored.focus();
        const len = restored.value.length;
        restored.setSelectionRange(len, len);
      }
    });

    document.getElementById('btn-seed-sample-vocab')?.addEventListener('click', async () => {
      const store = this.getStore();
      if (!store) return;
      await store.saveVocabulariesBatch(SAMPLE_VOCABULARIES);
      this.setStatus(`✅ 已載入並發布 ${SAMPLE_VOCABULARIES.length} 筆內建範例生詞！`);
      await this.onVocabUpdated();
      await this.render();
    });

    this.container.querySelectorAll('[data-edit-vocab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-edit-vocab');
        const target = this.vocabularies.find((v) => v.vocabId === id);
        if (!target) return;
        const decomposed = decomposeWord(target.word);
        this.editingVocabId = target.vocabId;
        this.editorMode = 'single';
        this.singleDraft = {
          word: target.word,
          source: target.source || '未分類',
          ttsOverride: target.ttsOverride || target.word,
          definition: target.definition || '',
          exampleSentence: target.exampleSentence || '',
          chars: (target.chars || []).map((c, idx) => {
            const meta = decomposed.chars[idx];
            return {
              char: c.char,
              zhuyin: [...(c.zhuyin || [])],
              tone: c.tone || '',
              selectedReading: formatZhuyinString(c.zhuyin, c.tone),
              readings: meta?.readings || [],
              isPolyphone: Boolean(meta?.isPolyphone),
              isUnknown: false
            };
          })
        };
        this.setStatus(`正在編輯「${target.word}」`);
        this._renderDOM();
        window.scrollTo?.({ top: 0, behavior: 'smooth' });
      });
    });

    this.container.querySelectorAll('[data-delete-vocab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const store = this.getStore();
        const id = btn.getAttribute('data-delete-vocab');
        if (!store || !id) return;
        await store.deleteVocabulary(id);
        this.setStatus('已刪除生詞。');
        await this.onVocabUpdated();
        await this.render();
      });
    });
  }

  _bindSettingsEvents() {
    document.getElementById('btn-save-family-id')?.addEventListener('click', async () => {
      const val = document.getElementById('settings-family-input')?.value || '';
      const check = validateFamilyId(val);
      if (!check.valid) {
        this.setStatus(check.error, true);
        this._renderDOM();
        return;
      }
      await this.onFamilyIdChange(check.familyId);
      this.setStatus(`✅ 已切換家庭暗號為「${check.familyId}」。`);
      await this.render();
    });

    document.getElementById('btn-save-profile')?.addEventListener('click', async () => {
      const store = this.getStore();
      if (!store) {
        this.setStatus('請先設定家庭暗號再儲存偏好。', true);
        this._renderDOM();
        return;
      }
      const pinRaw = (document.getElementById('settings-pin-input')?.value || '').trim();
      if (!/^\d{4}$/.test(pinRaw)) {
        this.setStatus('家長鎖 PIN 碼必須是 4 位數字（例如：0000）。', true);
        this._renderDOM();
        return;
      }
      const countRaw = Number(document.getElementById('settings-round-size')?.value || 5);
      const wordsPerRound = Math.max(1, Math.min(10, Math.round(countRaw)));

      await store.saveProfile({ pin: pinRaw, wordsPerRound });
      this.setStatus('✅ 已儲存家長鎖 PIN 碼與每輪題數設定！');
      await this.render();
    });

    document.getElementById('btn-save-firebase')?.addEventListener('click', async () => {
      const text = document.getElementById('settings-firebase-json')?.value || '';
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        this.setStatus('Firebase 設定 JSON 格式錯誤，請直接貼上完整物件。', true);
        this._renderDOM();
        return;
      }
      const res = await this.onFirebaseConfigChange(parsed);
      if (!res.ok) {
        this.setStatus(res.error || 'Firebase 設定無效', true);
        this._renderDOM();
        return;
      }
      this.setStatus('✅ 已儲存 Firebase 設定並切換為雲端同步模式！');
      await this.render();
    });

    document.getElementById('btn-clear-firebase')?.addEventListener('click', async () => {
      await this.onFirebaseConfigChange(null);
      this.setStatus('已清除 Firebase 設定，切回本機隔離模式。');
      await this.render();
    });
  }
}

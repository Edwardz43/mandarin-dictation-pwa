/**
 * Firebase Web App 設定管理模組（Spark 免費方案，無打包純靜態部署相容）
 * 支援兩種設定方式：
 * 1. 直接填入下方 DEFAULT_FIREBASE_CONFIG（適合全家人統一 GitHub Pages 部署）
 * 2. 透過家長端「家庭與雲端設定」貼上 Firebase JSON 並儲存至本機 localStorage
 */

export const FIREBASE_CONFIG_STORAGE_KEY = 'mandarin_dictation_firebase_config_v1';

export const DEFAULT_FIREBASE_CONFIG = Object.freeze({
  apiKey: 'AIzaSyB5gIdrGYACFG6hNMPKdhEdDJ4VrcxXGR8',
  authDomain: 'mandarin-dictation-tw-2026.firebaseapp.com',
  projectId: 'mandarin-dictation-tw-2026',
  storageBucket: 'mandarin-dictation-tw-2026.firebasestorage.app',
  messagingSenderId: '1022343375163',
  appId: '1:1022343375163:web:cb6db14724f79fc7286f1e'
});

/**
 * 檢查 Firebase 設定是否包含連線所需的必要欄位
 * @param {object|null|undefined} cfg
 * @returns {boolean}
 */
export function isFirebaseConfigured(cfg) {
  if (!cfg || typeof cfg !== 'object') return false;
  const apiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey.trim() : '';
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  return apiKey.length > 0 && projectId.length > 0;
}

/**
 * 清理並正規化 Firebase 設定物件
 * @param {object} raw
 * @returns {object}
 */
export function normalizeFirebaseConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    apiKey: typeof src.apiKey === 'string' ? src.apiKey.trim() : '',
    authDomain: typeof src.authDomain === 'string' ? src.authDomain.trim() : '',
    projectId: typeof src.projectId === 'string' ? src.projectId.trim() : '',
    storageBucket: typeof src.storageBucket === 'string' ? src.storageBucket.trim() : '',
    messagingSenderId:
      typeof src.messagingSenderId === 'string' ? src.messagingSenderId.trim() : '',
    appId: typeof src.appId === 'string' ? src.appId.trim() : ''
  };
}

/**
 * 載入有效 Firebase 設定（localStorage 覆寫優先於 DEFAULT_FIREBASE_CONFIG）
 * @param {Storage} storage
 * @returns {object}
 */
export function loadFirebaseConfig(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') {
    return { ...DEFAULT_FIREBASE_CONFIG };
  }
  try {
    const raw = storage.getItem(FIREBASE_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FIREBASE_CONFIG };
    const parsed = JSON.parse(raw);
    const merged = {
      ...DEFAULT_FIREBASE_CONFIG,
      ...normalizeFirebaseConfig(parsed)
    };
    return merged;
  } catch {
    return { ...DEFAULT_FIREBASE_CONFIG };
  }
}

/**
 * 儲存 Firebase 設定至 localStorage
 * @param {object} config
 * @param {Storage} storage
 * @returns {{ ok: boolean, config?: object, error?: string }}
 */
export function saveFirebaseConfig(config, storage = globalThis.localStorage) {
  const normalized = normalizeFirebaseConfig(config);
  if (!isFirebaseConfigured(normalized)) {
    return {
      ok: false,
      error: '設定檔必須至少包含 apiKey 與 projectId。'
    };
  }
  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, error: '目前環境不支援本機儲存。' };
  }
  try {
    storage.setItem(FIREBASE_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    return { ok: true, config: normalized };
  } catch {
    return { ok: false, error: '無法儲存 Firebase 設定。' };
  }
}

/**
 * 清除本機儲存的 Firebase 設定（恢復為 DEFAULT_FIREBASE_CONFIG）
 * @param {Storage} storage
 */
export function clearFirebaseConfig(storage = globalThis.localStorage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(FIREBASE_CONFIG_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

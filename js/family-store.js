/**
 * 家庭專屬暗號（familyId）資料隔離與雲端／本機雙後端儲存引擎（SPEC §3.1 & AC-05）
 * - Firestore 路徑嚴格隔離於 families/{familyId}/...
 * - 未設定 Firebase 時自動使用 familyId 命名空間隔離的 localStorage 後端
 */
import { isFirebaseConfigured } from './firebase-config.js';
import { normalizeVocabEntry } from './vocab-parser.js';

export const FAMILY_ID_STORAGE_KEY = 'mandarin_dictation_family_id_v1';
export const LOCAL_CLOUD_PREFIX = 'mandarin_dictation_cloud_v1';
const FAMILY_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{2,39}$/;

export const DEFAULT_PROFILE = Object.freeze({
  pin: '0000',
  wordsPerRound: 5,
  defaultSpeechMode: 'normal'
});

const FIREBASE_APP_CDN = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
const FIREBASE_FIRESTORE_CDN =
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

let cachedFirestoreModulePromise = null;

async function defaultFirestoreFactory(firebaseConfig) {
  if (!cachedFirestoreModulePromise) {
    cachedFirestoreModulePromise = Promise.all([
      import(FIREBASE_APP_CDN),
      import(FIREBASE_FIRESTORE_CDN)
    ]);
  }
  const [appMod, fsMod] = await cachedFirestoreModulePromise;
  const appName = `dictation_${firebaseConfig.projectId || 'default'}`;
  const existing = appMod.getApps().find((a) => a.name === appName);
  const app = existing || appMod.initializeApp(firebaseConfig, appName);
  const db = fsMod.getFirestore(app);
  return { db, fsMod };
}

/**
 * 正規化 familyId（去除前後空白並轉小寫）
 * @param {string} raw
 * @returns {string}
 */
export function normalizeFamilyId(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

/**
 * 驗證 familyId 格式（3–40 碼小寫英數字、連字號或底線）
 * @param {string} raw
 * @returns {{ valid: boolean, familyId: string, error?: string }}
 */
export function validateFamilyId(raw) {
  const familyId = normalizeFamilyId(raw);
  if (!familyId) {
    return { valid: false, familyId: '', error: '請輸入家庭專屬暗號（例如：lin-family-2026）。' };
  }
  if (!FAMILY_ID_PATTERN.test(familyId)) {
    return {
      valid: false,
      familyId,
      error: '暗號須為 3–40 碼小寫英文、數字、連字號（-）或底線（_），且開頭須為英數字。'
    };
  }
  return { valid: true, familyId };
}

export function getSavedFamilyId(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') return '';
  try {
    const raw = storage.getItem(FAMILY_ID_STORAGE_KEY);
    const check = validateFamilyId(raw || '');
    return check.valid ? check.familyId : '';
  } catch {
    return '';
  }
}

export function setSavedFamilyId(rawFamilyId, storage = globalThis.localStorage) {
  const check = validateFamilyId(rawFamilyId);
  if (!check.valid) return check;
  if (!storage || typeof storage.setItem !== 'function') {
    return { valid: false, familyId: check.familyId, error: '目前環境不支援儲存。' };
  }
  try {
    storage.setItem(FAMILY_ID_STORAGE_KEY, check.familyId);
    return check;
  } catch {
    return { valid: false, familyId: check.familyId, error: '無法儲存家庭暗號。' };
  }
}

export function clearSavedFamilyId(storage = globalThis.localStorage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(FAMILY_ID_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

class LocalFamilyBackend {
  constructor(familyId, storage) {
    this.familyId = familyId;
    this.storage = storage;
  }

  _key(subpath) {
    return `${LOCAL_CLOUD_PREFIX}:${this.familyId}:${subpath}`;
  }

  _readJson(subpath, fallback) {
    if (!this.storage || typeof this.storage.getItem !== 'function') return fallback;
    try {
      const raw = this.storage.getItem(this._key(subpath));
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  _writeJson(subpath, value) {
    if (!this.storage || typeof this.storage.setItem !== 'function') return false;
    this.storage.setItem(this._key(subpath), JSON.stringify(value));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent('mandarin-family-sync', {
          detail: { familyId: this.familyId, subpath }
        })
      );
    }
    return true;
  }

  async listVocabularies() {
    const list = this._readJson('vocabularies', []);
    if (!Array.isArray(list)) return [];
    return [...list].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  }

  async saveVocabulary(vocab) {
    const list = await this.listVocabularies();
    const idx = list.findIndex((item) => item.vocabId === vocab.vocabId);
    if (idx >= 0) {
      list[idx] = vocab;
    } else {
      list.unshift(vocab);
    }
    this._writeJson('vocabularies', list);
    return vocab;
  }

  async saveVocabulariesBatch(vocabList) {
    const existing = await this.listVocabularies();
    const byId = new Map(existing.map((item) => [item.vocabId, item]));
    for (const item of vocabList) {
      byId.set(item.vocabId, item);
    }
    const merged = Array.from(byId.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    this._writeJson('vocabularies', merged);
    return vocabList;
  }

  async deleteVocabulary(vocabId) {
    const list = await this.listVocabularies();
    const filtered = list.filter((item) => item.vocabId !== vocabId);
    this._writeJson('vocabularies', filtered);
  }

  async getProfile() {
    const saved = this._readJson('profile', {});
    return {
      ...DEFAULT_PROFILE,
      ...(saved && typeof saved === 'object' ? saved : {})
    };
  }

  async saveProfile(partialProfile) {
    const current = await this.getProfile();
    const next = {
      ...current,
      ...(partialProfile && typeof partialProfile === 'object' ? partialProfile : {})
    };
    this._writeJson('profile', next);
    return next;
  }

  async appendPracticeLog(logObj) {
    const list = await this.listPracticeLogs();
    const idx = list.findIndex((item) => item.logId === logObj.logId);
    if (idx >= 0) {
      list[idx] = logObj;
    } else {
      list.unshift(logObj);
    }
    this._writeJson('practice_logs', list);
    return logObj;
  }

  async listPracticeLogs() {
    const list = this._readJson('practice_logs', []);
    if (!Array.isArray(list)) return [];
    return [...list].sort((a, b) =>
      String(b.completedAt || '').localeCompare(String(a.completedAt || ''))
    );
  }

  subscribeVocabularies(callback) {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return () => {};
    }
    const expectedKey = this._key('vocabularies');
    const onStorage = (event) => {
      if (event.key === expectedKey) {
        this.listVocabularies().then(callback).catch(() => {});
      }
    };
    const onCustom = (event) => {
      if (
        event.detail?.familyId === this.familyId &&
        event.detail?.subpath === 'vocabularies'
      ) {
        this.listVocabularies().then(callback).catch(() => {});
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('mandarin-family-sync', onCustom);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('mandarin-family-sync', onCustom);
    };
  }
}

export class FamilyDataStore {
  /**
   * @param {{
   *   familyId: string,
   *   firebaseConfig?: object,
   *   storage?: Storage,
   *   firestoreFactory?: Function
   * }} options
   */
  constructor({
    familyId,
    firebaseConfig = null,
    storage = globalThis.localStorage,
    firestoreFactory = null
  }) {
    const check = validateFamilyId(familyId);
    if (!check.valid) {
      throw new Error(check.error || '無效的 familyId');
    }

    this.familyId = check.familyId;
    this.firebaseConfig = firebaseConfig;
    this.storage = storage;
    this.firestoreFactory = firestoreFactory || defaultFirestoreFactory;
    this.localBackend = new LocalFamilyBackend(this.familyId, storage);

    this.mode = isFirebaseConfigured(firebaseConfig) ? 'firestore' : 'local';
    this.lastError = '';
    this._fsPromise = null;
  }

  getMode() {
    return this.mode;
  }

  async _getFirestore() {
    if (this.mode !== 'firestore') return null;
    if (!this._fsPromise) {
      this._fsPromise = this.firestoreFactory(this.firebaseConfig).catch((err) => {
        this.mode = 'local';
        this.lastError = err?.message || 'Firebase 連線失敗，已暫時切換為本機隔離模式';
        return null;
      });
    }
    return this._fsPromise;
  }

  async listVocabularies() {
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.listVocabularies();

    const { db, fsMod } = fs;
    const colRef = fsMod.collection(db, 'families', this.familyId, 'vocabularies');
    const q = fsMod.query(colRef, fsMod.orderBy('createdAt', 'desc'));
    const snapshot = await fsMod.getDocs(q);
    return snapshot.docs.map((docSnap) => docSnap.data());
  }

  async saveVocabulary(rawVocab) {
    const normalized = normalizeVocabEntry(rawVocab);
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.saveVocabulary(normalized);

    const { db, fsMod } = fs;
    const docRef = fsMod.doc(
      db,
      'families',
      this.familyId,
      'vocabularies',
      normalized.vocabId
    );
    await fsMod.setDoc(docRef, normalized);
    return normalized;
  }

  async saveVocabulariesBatch(rawList) {
    const normalizedList = (Array.isArray(rawList) ? rawList : []).map((raw) =>
      normalizeVocabEntry(raw)
    );
    if (normalizedList.length === 0) return [];

    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.saveVocabulariesBatch(normalizedList);

    const { db, fsMod } = fs;
    const batch = fsMod.writeBatch(db);
    for (const item of normalizedList) {
      const docRef = fsMod.doc(
        db,
        'families',
        this.familyId,
        'vocabularies',
        item.vocabId
      );
      batch.set(docRef, item);
    }
    await batch.commit();
    return normalizedList;
  }

  async deleteVocabulary(vocabId) {
    if (!vocabId) return;
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.deleteVocabulary(vocabId);

    const { db, fsMod } = fs;
    const docRef = fsMod.doc(db, 'families', this.familyId, 'vocabularies', vocabId);
    await fsMod.deleteDoc(docRef);
  }

  async getProfile() {
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.getProfile();

    const { db, fsMod } = fs;
    const docRef = fsMod.doc(db, 'families', this.familyId, 'settings', 'profile');
    const snap = await fsMod.getDoc(docRef);
    const data = snap.exists() ? snap.data() : {};
    return {
      ...DEFAULT_PROFILE,
      ...(data && typeof data === 'object' ? data : {})
    };
  }

  async saveProfile(partialProfile) {
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.saveProfile(partialProfile);

    const { db, fsMod } = fs;
    const current = await this.getProfile();
    const next = {
      ...current,
      ...(partialProfile && typeof partialProfile === 'object' ? partialProfile : {})
    };
    const docRef = fsMod.doc(db, 'families', this.familyId, 'settings', 'profile');
    await fsMod.setDoc(docRef, next, { merge: true });
    return next;
  }

  async appendPracticeLog(logObj) {
    if (!logObj || !logObj.logId) return null;
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.appendPracticeLog(logObj);

    const { db, fsMod } = fs;
    const docRef = fsMod.doc(
      db,
      'families',
      this.familyId,
      'practice_logs',
      logObj.logId
    );
    await fsMod.setDoc(docRef, logObj);
    return logObj;
  }

  async listPracticeLogs() {
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.listPracticeLogs();

    const { db, fsMod } = fs;
    const colRef = fsMod.collection(db, 'families', this.familyId, 'practice_logs');
    const q = fsMod.query(colRef, fsMod.orderBy('completedAt', 'desc'));
    const snap = await fsMod.getDocs(q);
    return snap.docs.map((docSnap) => docSnap.data());
  }

  async subscribeVocabularies(callback) {
    const fs = await this._getFirestore();
    if (!fs) return this.localBackend.subscribeVocabularies(callback);

    const { db, fsMod } = fs;
    const colRef = fsMod.collection(db, 'families', this.familyId, 'vocabularies');
    const q = fsMod.query(colRef, fsMod.orderBy('createdAt', 'desc'));
    return fsMod.onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((docSnap) => docSnap.data());
        callback(docs);
      },
      (err) => {
        this.lastError = err?.message || '即時同步監聽中斷';
      }
    );
  }
}

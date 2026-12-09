# Firebase Firestore 雲端同步設定指南（Spark 免費方案）

本專案支援免註冊登入、以 **家庭專屬暗號（`familyId`）** 隔離資料的跨裝置同步架構（手機家長出題 ↔ iPad 學生練功）。

## 1. 建立免費 Firebase 專案

1. 前往 [Firebase Console](https://console.firebase.google.com/) 並點選「新增專案」。
2. 專案方案維持預設 **Spark 免費方案**（免綁定信用卡）。
3. 進入專案後，從左側選單選擇 **Build → Firestore Database**，點選「建立資料庫」，地區可選擇 `asia-east1 (Taiwan)` 或最近的區域。

## 2. 套用資料隔離安全規則（`firestore.rules`）

1. 在 Firestore Database 頁籤中切換至 **規則（Rules）**。
2. 複製本專案根目錄 [firestore.rules](../firestore.rules) 的內容貼上並「發布」。
   - 此規則會禁止列舉 `/families` 根目錄，僅允許知道特定 `familyId`（小寫英文／數字／`-`／`_`，長度 3–40 字元）的裝置讀寫該家庭自己的 `vocabularies`、`practice_logs` 與 `settings/profile`。

## 3. 取得 Web App 設定檔並連線

1. 點選 Firebase Console 左上角齒輪 → **專案設定** → 下方「您的應用程式」選擇 **網頁 (`</>`)** 註冊應用程式。
2. 複製產生的 `firebaseConfig` JSON（包含 `apiKey`、`authDomain`、`projectId` 等欄位）。
3. 您可用以下任一種方式套用設定：
   - **方法 A（公開 Repo 推薦：免改程式碼，直接於各裝置網頁設定）**：在手機或瀏覽器開啟本 PWA，進入 **家長模式 → ⚙️ 家庭與雲端設定**，貼上 `firebaseConfig` JSON 並點擊「儲存 Firebase 設定並連線」（儲存於各裝置本機 `localStorage`，手機端與 iPad 端各貼一次即可）。
   - **方法 B（寫入靜態檔案統一發布）**：將欄位填入 `js/firebase-config.js` 的 `DEFAULT_FIREBASE_CONFIG` 中並推送至 GitHub Pages，全家所有裝置開啟網址即可直接同步。⚠️ **注意**：若倉庫為 Public Repo，切勿在未搭配嚴格 `firestore.rules`（例如限定家庭暗號 SHA-256 雜湊或啟用 Firebase Auth）的情況下直接推送正式 `DEFAULT_FIREBASE_CONFIG`，以免公開訪客預設連線並寫入您的 Firestore 資料庫。

## 4. 跨裝置同步步驟（AC-05）

1. 在手機端家長模式設定您的家庭暗號（例如：`lin-family-2026`），輸入生詞並按「儲存並發布」。
2. 在 iPad 端點擊頂部「🏠 暗號」輸入相同的 `lin-family-2026`，系統即會自動拉取最新題庫（若未設定 Firebase 連線，系統則會自動切換為「本機隔離模式」方便單機測試）。

# 國語聽寫練功坊 PWA（v2.0）

專為國小三年級學童與家長設計的國語聽寫練習應用程式，支援 **iPad 橫向螢幕 + Apple Pencil 手寫防誤觸** 測驗，以及 **家長手機響應式出題與成效儀表板**。

## 專案特色

- **學生端（iPad 橫向雙欄式練功坊）**
  - 左欄提示、右欄手寫（34% / 66%），作答階段全面隱藏注音符號，完整考驗「音・形・義」連結。
  - Apple Pencil 專屬防誤觸畫布（`touch-action: none`、過濾 `pointerType === 'pen'`、阻絕 iPadOS Scribble 干擾）。
  - 內建「正常（0.85x）」與「慢速（0.55x）」`zh-TW` 語音朗讀，支援 `ttsOverride` 破音字修正。
  - 對答案後整合教育部《重編國語辭典修訂本》與《國語小字典》一鍵查詢。
  - 錯字強制進行三階段階梯式罰寫（`22%` 深色描紅 → `8%` 淡色提示 → `0%` 空白默寫），搭配筆順動畫、字元級標準筆畫數／空間散佈／描紅輪廓／注音聲調位置嚴格防呆，以及 0px 固定不跑位手寫格。
- **家長端（手機直立響應式出題與檢核儀表板）**
  - 依學校課本進度管理生詞、自動拆解注音與聲調、校正破音字發音並即時同步至學生端。
  - 學習成效 Dashboard：連續練功天數（Streak）熱力圖、單元熟練度進度條、高頻錯字 Top 10、國字 vs. 注音錯誤比例分析。
  - 透過 `familyId` 家庭專屬暗號隔離 Firebase Firestore 資料，免繁瑣登入註冊。

## 技術架構

- **前端**：Vanilla JS (ES6+)、HTML5 Canvas API、CSS Grid / Flexbox（No-build 純靜態架構）
- **筆順與字型**：Hanzi Writer v3.5+ 繁體中文向量筆順庫、iPadOS 系統標楷體（BiauKai / DFKai-SB）
- **語音引擎**：Web Speech API（`window.speechSynthesis`，`zh-TW`）
- **雲端同步與離線快取**：Firebase Firestore（Spark 免費方案）+ PWA Service Worker
- **部署目標**：靜態託管（GitHub Pages / Cloudflare Pages / Firebase Hosting）

## 開發里程碑（Roadmap）

1. ✅ **Milestone 1**：iPad 核心手寫與雙欄聽寫介面（已完成，含階段三嚴格校驗與零跑位鎖定；對應 AC-01 ~ AC-04）
2. ✅ **Milestone 2**：Firebase 雲端同步與家長出題後台（已完成並通過手機 ↔ iPad 跨機雲端同步實測：`mandarin-dictation-tw-2026` / `asia-east1`；對應 AC-05）
3. ⬜ **Milestone 3**：學習數據留存與家長 Dashboard（待開發；對應 AC-06）

## 線上部署與設定文件

- GitHub Pages 網址：`https://edwardz43.github.io/mandarin-dictation-pwa/`
- Firebase 雲端同步設定指南：[docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md)（安全規則：[firestore.rules](firestore.rules)）
- 本地完整規格書：[docs/SPEC.md](docs/SPEC.md)
- 原始規格書（Google Docs）：[專案規格書與驗收標準：國語聽寫練功坊 PWA（v2.0 完整版）](https://docs.google.com/document/d/1_rgMvreUMVh1Hk0KkDZE5YMhahEaMyWWAxxX2SiFljs/edit)

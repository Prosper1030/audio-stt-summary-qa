# Audio/Video → STT → Summary → Q&A → Export

完整的音檔轉文字 → 摘要 → 智能問答 → 匯出 MVP 專案

## 功能特色

✅ **音檔/影片上傳**: 支援 mp3, wav, m4a, mp4 格式（影片自動提取音訊）
✅ **語音轉文字**: 使用 OpenAI Whisper API 進行高精度轉錄
✅ **文稿修正**: 自動去除口語贅字、加標點、分段
✅ **智能摘要**: 生成條列重點 + 段落摘要
✅ **問題預測**: 自動產生 5-10 個相關問題及提示
✅ **互動問答**: 基於文稿內容回答問題，附引用來源
✅ **一鍵匯出**: 可列印/存為 PDF 的完整筆記頁

## 技術堆疊

**後端:**
- Node.js + Express
- OpenAI API (Whisper + GPT-4o-mini)
- Multer (檔案上傳)
- FFmpeg (影片音訊提取)

**前端:**
- 原生 HTML/CSS/JavaScript
- 響應式設計
- 瀏覽器原生列印功能

## 快速開始

### 1. 安裝依賴

```bash
npm install
```

### 2. 設定環境變數

複製 `.env.example` 為 `.env` 並填入你的 OpenAI API Key：

```bash
cp .env.example .env
```

編輯 `.env`:
```
OPENAI_API_KEY=sk-your-api-key-here
PORT=3000
```

### 3. 啟動伺服器

```bash
npm start
```

或使用開發模式（自動重啟）:
```bash
npm run dev
```

### 4. 開啟瀏覽器

前往 `http://localhost:3000`

## 使用流程

1. **上傳音檔** - 選擇音檔並點擊「上傳並處理」
2. **查看逐字稿** - 自動修正後的完整文稿
3. **閱讀摘要** - 條列重點 + 段落摘要
4. **互動問答** - 點擊預測問題或自行提問
5. **匯出筆記** - 列印/存為 PDF

## API 端點

### POST `/api/upload`
上傳音檔並處理

**Request:**
- `multipart/form-data`
- `audio`: 音檔檔案

**Response:**
```json
{
  "sessionId": "1234567890",
  "transcript": "修正後的逐字稿...",
  "summary": "摘要內容...",
  "predictedQuestions": [
    {"question": "...", "hint": "..."}
  ]
}
```

### POST `/api/qa`
提問並獲得答案

**Request:**
```json
{
  "sessionId": "1234567890",
  "question": "你的問題"
}
```

**Response:**
```json
{
  "question": "你的問題",
  "answer": "AI 回答",
  "citations": ["引用的原文段落1", "引用的原文段落2"]
}
```

### GET `/api/session/:id`
取得 session 資料

**Response:**
```json
{
  "transcript": "...",
  "summary": "...",
  "predictedQuestions": [...],
  "qaHistory": [...],
  "filename": "...",
  "createdAt": "..."
}
```

## 專案結構

```
.
├── server.js           # Express 後端伺服器
├── package.json        # 依賴配置
├── .env                # 環境變數（需自行建立）
├── .env.example        # 環境變數範例
├── README.md           # 專案說明
├── public/             # 前端檔案
│   ├── index.html      # 主頁面
│   ├── style.css       # 樣式
│   └── app.js          # 前端邏輯
└── uploads/            # 暫存音檔（自動建立，處理後刪除）
```

## 注意事項

- **API Key**: 需要有效的 OpenAI API Key
- **FFmpeg**: 影片功能需要 FFmpeg（套件會自動安裝，無需手動安裝）
- **檔案大小**: OpenAI Whisper API 限制為 25MB
- **處理時間**:
  - 音檔：約 30 秒至數分鐘
  - 影片：會先提取音訊（額外 10-30 秒），再進行轉錄
- **Session 儲存**: 目前使用記憶體儲存，伺服器重啟後會遺失（生產環境應使用資料庫）
- **費用**: 使用 OpenAI API 會產生費用（Whisper 約 $0.006/分鐘，GPT-4o-mini 約 $0.15/1M tokens）

## MVP 特性

這是一個最小可行產品（MVP），重點在於：
- ✅ 功能完整可運作
- ✅ 流程順暢
- ✅ 快速開發
- ⚠️ UI 簡潔實用（非精美設計）
- ⚠️ 沒有複雜的資料庫設計
- ⚠️ 沒有使用者驗證系統

## 未來改進方向

- [ ] 加入資料庫儲存 sessions
- [x] 支援影片上傳（ffmpeg 抽音）✅ 已完成
- [ ] 使用者登入系統
- [ ] 更多匯出格式（Word, Markdown）
- [ ] 時間戳記功能
- [ ] 多語言支援
- [ ] 批次處理功能
- [ ] 支援更多影片格式（AVI, MOV, MKV 等）

## License

MIT

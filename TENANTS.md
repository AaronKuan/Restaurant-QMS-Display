# 客戶客製化設定指南（Multi-Tenant Display）

每個客戶透過根路徑的英文代號對應專屬網址：

- 預設展示頁：`https://restaurant-qms-display.vercel.app/`
- 客戶專屬頁：`https://restaurant-qms-display.vercel.app/<英文代號>`（例如 `/teatop`）
- 手機模擬叫號機鍵盤：`https://restaurant-qms-display.vercel.app/<英文代號>/keypad`（例如 `/teatop/keypad`，支援加上 `?room=<頻道代碼>` 與看板配對）
- 關閉模擬資料（接真實掃碼槍）：在網址加上 `?demo=0`，例如 `https://restaurant-qms-display.vercel.app/teatop?demo=0`

## 如何新增一個測試客戶（3 步驟）

1. **複製範例資料夾**
   複製 `public/tenants/teatop/` 並改名為新客戶的英文小寫代號（僅限小寫英數字、`-`、`_`），例如 `public/tenants/kebuke/`。

2. **放入圖片素材**
   - Logo：`public/tenants/kebuke/logo.png`（或 `.svg`，建議透明底 PNG/SVG）
   - 輪播圖：`public/tenants/kebuke/slides/01.jpg`、`02.jpg` ...（左側輪播區約為 **4:3** 比例，建議尺寸 `1200×900` 或 `1600×1200`）

3. **編輯 `public/tenants/kebuke/config.json`**
   修改 `brandName`、`brandSubtitle`、`logo`、`slides` 與 `theme` 配色，推送至 Git / Vercel 部署後即可存取 `/kebuke`。

## `config.json` 欄位說明

| 欄位 | 說明 | 備註 |
| :--- | :--- | :--- |
| `brandName` | 顯示在左下角 Logo 旁的品牌名稱 | 必填 |
| `brandSubtitle` | 品牌名稱下方的副標題（如分店名或標語） | 選填，留空不顯示 |
| `showBrandName` | 是否在 Logo 旁顯示文字版品牌名稱 | 預設 `true`；若 Logo 圖本身已含完整品牌字（如橫式字標），可設為 `false` |
| `logo` | Logo 圖片路徑（如 `/tenants/teatop/logo.png`） | 留空或載入失敗時會自動顯示 `logoFallbackText` 色塊 |
| `logoFallbackText` | 無 Logo 圖片時的 1~3 字縮寫 | 選填 |
| `pageTitle` | 瀏覽器分頁標題 | 選填 |
| `slideIntervalMs` | 輪播切換間隔（毫秒，預設 `10000`） | 範圍 `2000` ~ `120000` |
| `slideFit` | 輪播圖片縮放方式（`cover` 或 `contain`） | 預設 `cover`（滿版裁切）；含文字或菜單的 16:9 海報建議設為 `contain`（完整顯示不裁切） |
| `slides` | 輪播圖陣列：`{ src, title, alt }` | 若圖片本身已含文字，`title` 可留空 `""` 隱藏底部文字遮罩 |
| `theme.background` | 最外層畫布底色 | 選填，未填則沿用預設值 |
| `theme.surface` | 「請取餐」卡片與底部資訊列底色 | 選填 |
| `theme.surfaceMuted` | 右下歷史號碼區塊底色 | 選填 |
| `theme.accent` | 主強調色（鈴鐺、當前叫號、新進歷史號碼漸變起色） | 選填 |
| `theme.textPrimary` | 主要文字與歷史號碼色 | 選填 |
| `theme.textSecondary` | 次要文字色（副標題、日期、地區） | 選填 |
| `theme.border` | 底部列邊框與分隔線色 | 選填 |
| `theme.logoBadgeBg` / `logoBadgeText` | 無圖片 Logo 時的底色與文字色 | 選填 |
| `theme.weatherAccent` | 天氣圖示顏色 | 選填 |
| `theme.carouselBorder` | 左側輪播區外框顏色 | 選填 |
| `labels` | `pickupTitle`、`pickupSubtitle`、`weatherTemp`、`weatherLocation` | 選填 |

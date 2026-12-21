# 盤點 Builder App 與選擇搬遷策略

## 適用條件

先[辨識應用類型](../SKILL.md)。需要舊應用程式碼或匯出目錄，以及獲准讀取的設定與授權清單。先以唯讀方式盤點，不執行匯出內容。

## 選擇搬遷策略

| 評估維度 | 策略 A：原生重構（TypeScript/ESM Worker + Bindings） | 策略 B：相容層搬遷（Compat Runtime + Pyodide） |
| --- | --- | --- |
| 適用情境 | 核心應用，希望移除 Python 相依並逐步改寫 | 大量應用，希望保留多數 Python Actions 或前端路由 |
| 前端 | 用 Vite 或 esbuild 建置到 `public/`，逐步改呼 `/api/*` | 保留原有呼叫，提供相容路由與 `window.__API_BASE__` 等設定 |
| Action | 將 `actions/*.py` 改為 TypeScript 函式和路由 | 在 `worker_threads` 透過 Pyodide 載入相容的 Python 程式 |
| 成本 | 需逐一移植並核對行為 | 需打包語言執行環境與套件，實測冷啟動、記憶體和執行時間 |

## 設定與影響

舊平台方法與授權不會自動移轉。先找出由舊後端代為檢查的資料權限、使用者 ID、檔案與排程。相容層只保留已實作的行為，仍需逐項對接資料服務和權限。確認舊環境如何停止寫入與排程，避免切換時重複執行。

## 執行步驟

1. **前端呼叫面 (`src/**/*.{ts,tsx,js,jsx}`)**：
   - 確認入口檔（`src/main.tsx` 或 `src/App.tsx`）。
   - 搜尋讀取的頁面全域變數：`__API_BASE__`、`__APP_ID__`、`__APP_SLUG__`、`__APP_TOKEN__`、`__IS_EXTERNAL__`、`__IS_AUTHENTICATED__`、`__PUB_API_BASE__`、`__CUSTOM_APP_ROOT__`。
   - 搜尋所有呼叫的舊後端路由（`/proxy/`、`/data-center/`、`/actions/`、`/ext/`、`/storage/`、`/files/`、`/data/objects`、`/custom-app-auth/`、`/auth/me`），並比對前端硬編碼的資料表名是否都在授權清單內。
2. **Python Actions (`actions/*.py`、`actions/manifest.json`、`actions/requirements.txt`)**：
   - 提取所有 `ctx.<module>.<method>` 呼叫（見[方法與路由對照表](./ctx-and-routes-mapping.md)）。
   - 檢查第三方套件依賴（如 `httpx`、`tzdata`、`cryptography`、`pillow`、`pypdf` 或原生 C 擴充）。
3. **平台設定與中繼資料（如 `_migration_meta.json` 或舊庫匯出）**：
   - **資料表參照 (`refs` / `app_data_references`)**：`table_name`、`published_columns`、`published_permissions`（`select` / `insert` / `update` / `delete`）、`is_public_readable`、`is_end_user_accessible`，以及是否仍使用舊 JSONB `custom_objects`。
   - **存取模式 (`access_mode`)**：`internal`（租戶內部成員）、`external`（外部終端用戶，區分 `allow_anonymous_access` 與既有 `custom_app_users` 帳號）、`self_built`（隨附整合／Open API）。
   - **排程 (`crons`)**：`active`、`schedule_kind`、`schedule_fields`、`timezone`、`action_name`、`params`。
   - **密鑰與外部連線**：`secret_keys`（僅記錄鍵名，勿將密鑰明文寫入檔案）與 `published_egress_service_ids`（目標 `base_url`、`auth_type`、`allowed_methods`、`allowed_path_prefix`、`timeout_ms`）。

## 成功判定

逐一列出來源、目標、權限、資料搬移方式、相依服務、可驗證行為與未解決事項。依此選擇策略，連同必須由使用者決定的替代方案交付。已確認實作範圍後再處理[前端](./frontend-and-access.md)與[資料](./data-and-jobs.md)。

## 失敗處理

### 缺少對應後端時停止

v2 沒有舊版單體平台的以下模組。列出使用位置與受影響流程，停下確認替代方案。可評估改用授權的資料庫查詢、外部 API 或明確回傳 `501` JSON。不可假造交易或成功回應。

- `ctx.erp.*`（訂單、發票、付款沖銷、薪資單等 ERP 交易動作）
- `ctx.approval.*`（舊簽核引擎）
- `ctx.knowledge.*`（舊企業知識庫檢索）
- `ctx.messaging.*` / `/api/v1/messaging/*`（舊通訊中心）
- `ctx.mcp.*` / `/api/v1/cowork/*`（舊桌面 Cowork 任務觸發）

缺少資料表授權或無法確認 Python 原生套件相容性時，將該項標成待確認，勿直接擴大權限或承諾可原樣執行。

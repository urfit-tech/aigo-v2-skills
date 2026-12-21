# 搬移資料、檔案與背景工作

## 適用條件

先完成[來源盤點](./assessment.md)並確認[存取模式](./frontend-and-access.md)。核對來源與目標資料、寫入時段、備份和回復方式。範例使用同專案的 `tenant-data` 資料庫。若要新建受管 PostgreSQL，需確認自架或 Dedicated 環境提供該引擎，Free 不支援新建。需要讀取線上資料時，先[核對控制面與身分](../SKILL.md#連線到平台前)。

## 選擇資料服務

- **資料庫選型**：
  - **多應用共用業務表（最常見）**：將舊租戶 Postgres 資料表匯入同一個 `aigo-rs` Project 的受管 PostgreSQL，所有相關 Worker 在 `wrangler.toml` 綁定同一個 `[[databases]]`：
    ```toml
    [[databases]]
    binding = "DB"
    database = "tenant-data"
    ```
    在 Worker 內以 `const rows = await env.DB.query("SELECT id, name FROM customers WHERE id = $1", [id]);` 查詢（回傳資料列陣列）。
    受管 PostgreSQL 不限制結果總列數或總位元組數，Worker 仍須容納整個陣列。遷移含長文的資料表時，用實際每頁筆數驗證清單和詳情頁。清單只取顯示欄位，詳情頁再依主鍵讀取全文。若舊環境仍回報 `maximum row limit` 或 `maximum payload size`，請確認 Worker Host 版本或先分頁查詢。
  - **單一應用獨立資料**：無跨應用共用需求時，亦可改用 `[[d1_databases]]`（SQLite + S3 WAL）搭配 `aigo d1 migrations apply`。

## 設定與影響

- **必須在 Worker 內補回欄位與讀寫權限檢查**：
  - 舊平台的 `/proxy`、`/data-center` 與 `ctx.db` 由中央後端強制檢查 `app_data_references`；在 `aigo-rs` 中，`env.DB` 不會代為檢查舊版的欄位與操作授權。
  - 遷移後的 Worker **必須**在伺服器端依 `published_columns` 過濾可讀寫欄位、依 `published_permissions` 限制 `select`/`insert`/`update`/`delete`、在外部端點檢查 `is_end_user_accessible`（匿名時檢查 `is_public_readable`），且**一律使用參數化查詢**（Postgres `$1, $2` 或 D1 `?`），資料表和欄位名只能取自事先核准的清單。
  - 若 Worker 自建內部管理表（如 `_aigo_app_users`、`_aigo_files`、`_aigo_blobs`），必須在通用資料表路由與 `ctx.db` 中明確封鎖 `_aigo_` 前綴，防止被前端或 Action 繞過讀寫。

- 舊版 JSONB `custom_objects` 需保留物件識別、擁有者與讀寫範圍。比較資料格式與舊版路由預期後再選擇資料表結構。

## 執行步驟

### 檔案儲存

- 在 `wrangler.toml` 宣告共用或專屬的 R2 Bucket：
  ```toml
  [[r2_buckets]]
  binding = "FILES"
  bucket_name = "project-files"
  ```
- 原生 R2 支援 `put`、`get`、`head`、`delete`、`list`、`createMultipartUpload` 與 `onlyIf` 原子條件寫入（自動 8 MiB 分塊，單次上限 `5 GiB - 5 MiB`）。
- 若舊應用依賴 `file_id` 與簽署下載網址（`ctx.storage.url(file_id, expires_in)`），在資料庫建立檔案索引表紀錄 `file_id -> r2_key, filename, mime_type, size`，並以 Project Secret 產生帶過期時間的 HMAC 簽署路由由 Worker 串流回傳 `R2Object.body`。

### 排程

舊平台排程通常帶有本地時區（如 `Asia/Taipei`），遷移至 `wrangler.toml` 的 `[triggers] crons` 時需確認時區與間隔。

1. **一律換算為 UTC**：例如 `Asia/Taipei` 每日 `02:30` 換算為 UTC 前一日 `18:30`；若為每週排程且當地時間 `< 08:00`，**星期也必須同步退一天**。
2. **明確指定星期編號規則**：
   - `aigo-rs` 預設依 Cloudflare 規則解讀數字星期（`1` = 星期日、`7` = 星期六）。
   - 若使用標準 UNIX Cron 星期編號（`0` 或 `7` = 星期日、`1` = 星期一 .. `6` = 星期六），**務必**在 `wrangler.toml` 加入：
     ```toml
     compatibility_flags = ["aigo_standard_cron"]
     ```
3. **非整除間隔排程**：舊版 `every_n_minutes` 若 `n` 無法整除 60（例如每 45 分鐘）且以 epoch 起算，無法用單一 5 欄 Cron 等價表示；應改為高頻 Cron 搭配資料庫上次執行時間判斷，或改用 Durable Object `setAlarm()`。
4. 在 Worker 匯出 `async scheduled(controller, env, ctx)`，依 `controller.cron` 分派對應工作。

### Secret、外部 API 與 AI

- **Secrets**：切勿將密鑰放入 `wrangler.toml` 的 `[vars]`。本機開發寫入 `.dev.vars`（加入 `.gitignore`）；正式環境先建立 Project Secret（多 Worker 共用專案時建議以 `<WORKER_NAME>__<KEY>` 命名），部署時重複指定 `--secret <SECRET_NAME>` 傳入完整參照清單。
- **外部 HTTP (`ctx.http.call`)**：改用標準 `fetch(url, { signal: AbortSignal.timeout(ms), redirect: "manual" })`（注意 `aigo-rs` 預設外部 `fetch` 若需自動跟隨轉址要明確傳 `redirect: "follow"`）。若沿用舊 Action 動態路徑，保留 `allowed_methods`、`allowed_path_prefix` 與私網 IP（SSRF）阻擋。
- **AI 呼叫 (`ctx.ai.complete`)**：綁定 `[ai] binding = "AI"`，透過 `await env.AI.run(model, { messages }, { shape: "openai" })` 走平台 AI Gateway。部署後在專案 AI Gateway 設定模型別名並授權該 Worker，先確認費用範圍再測試。若只在本機測試，可在 `.dev.vars` 設定 `OPENROUTER_API_KEY` 或 `AIGO_AI_BASE_URL` + `AIGO_AI_API_KEY`。

## 成功判定

用核准的樣本比對筆數、欄位、資料型別和檔案內容。核對未授權欄位會被拒絕、簽署連結到期後失效，並用實際時區驗證至少一次跨日或跨星期的排程。外部呼叫需核對目的地、授權與預期結果。

## 失敗處理

資料不一致時先暫停切換，保留來源和已寫入結果，依主鍵比對差異後處理。排程不符時核對[時區換算](./ctx-and-routes-mapping.md#3-cron-時區與表達式換算速查)和重複執行風險。外部呼叫結果不明時先查紀錄，避免重複扣款或寫入。

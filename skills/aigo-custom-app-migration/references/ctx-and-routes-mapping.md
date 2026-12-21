# AI-GO Custom App `ctx` SDK 與舊版 HTTP 路由遷移對照表

本參考文件提供舊版 AI-GO `CustomApp` 的 Python `ActionContext` (`execute(ctx)`) 與前端 `/api/v1/*` 呼叫遷移至 `aigo-rs` Worker 的完整映射細節。

## 1. Python `ActionContext` (`ctx.*`) 對照表

| 舊版 `ctx` 屬性／方法 | 舊版語意 | `aigo-rs` 原生重構（策略 A） | 相容層 + Pyodide（策略 B） |
| --- | --- | --- | --- |
| `ctx.params` | 前端呼叫 Action 傳入的 JSON 物件（或 Cron 設定的 `params`） | `await request.json()` 解析請求 body（Cron 則由排程表傳入） | 由 `/actions/.../run/{name}` 讀取 `{ params }` 傳入 Python `ctx.params` |
| `ctx.app_id` / `ctx.tenant_id` / `ctx.action_name` / `ctx.env` | 應用 UUID、租戶 UUID、腳本名、環境 (`"online"` \| `"dev"`) | 由 `env` 變數（`[vars]`）或路由參數提供 | 於建置期寫入 Worker 設定並注入 `ctx` |
| `ctx.user_id` / `ctx.user_roles` / `ctx.user_permissions` | 當前操作者身分與唯讀角色／權限快照 | `internal` 讀 `x-aigo-user-id`、`x-aigo-roles`、`x-aigo-teams`；`external` 驗 Bearer Token | 由 `identityOf(request.headers)` 或外部 App Token 解析後映射權限清單 |
| `ctx.db.query(table, limit, offset, order_by, search, select, ...)` | 經 App Data Proxy 查詢已授權資料表（回傳資料列陣列或計數） | 以參數化 SQL 查詢 `env.DB.query(sql, params)`（Postgres）或 `env.DB.prepare(...).all()`（D1） | 在相容層檢查 `refs[table]` 的 `published_columns` 與 `select` 權限後轉譯為參數化 SQL |
| `ctx.db.insert(table, data)` / `update(table, id, data)` / `remove(table, id)` | 經 App Data Proxy 新增／更新／刪除單筆資料 | 參數化 `INSERT ... RETURNING *` / `UPDATE` / `DELETE` | 檢查 `insert` / `update` / `delete` 權限與欄位白名單後執行 SQL |
| `ctx.db.list_tables()` / `query_table(table, options)` / `insert_row` / `update_row` / `delete_row` | Data Center 風格查詢（`page`/`page_size ≤ 200`，回 `{ items, total, page, page_size }`，支援 `eq`/`contains`/`gte`/`lte`） | 以 SQL `COUNT(*)` + `LIMIT/OFFSET` 實作分頁 API | 在相容層重現 `{ items, total, page, page_size }` 信封與日期／數值序列化格式 |
| `ctx.db.query_object` / `insert_object` / `update_object` / `remove_object` / `list_custom_objects` | 舊版 JSONB Custom Objects CRUD | 建議正規化為正式資料表（D1 或 Postgres），或以單一 JSONB 表查詢 | 以資料庫內的物件定義與 JSONB 紀錄表相容處理 |
| `ctx.storage.upload` / `presign_upload` / `confirm_upload` / `url` / `list` / `delete` | App 專屬檔案上傳、列舉、刪除與簽署下載 URL | `[[r2_buckets]]` (`env.FILES.put/get/list/delete`) + HMAC 簽署下載端點 | 將內容存入共用 R2 Bucket，於 `_aigo_files` 維護 `file_id` 與 metadata，簽發 HMAC URL |
| `ctx.http.call(service, path, method, headers, json, params, timeout)` | 呼叫已授權的外部 Egress Service | 原生 `fetch()`（注意如需跟隨 3xx 需設 `redirect: "follow"`） | 核對 `_egress_services` 的 `base_url`、`allowed_methods`、`allowed_path_prefix`，並以 `net.BlockList` 阻擋私網 IPv4/IPv6 (SSRF) |
| `ctx.secrets.get(key)` | 讀取綁定給該 App 的密鑰 | 直接讀取 `env.<SECRET_NAME>`（部署時以 `--secret` 傳入完整參照清單） | 將 `key` 映射至 `<WORKER_PREFIX>__<KEY>` 環境變數回傳 |
| `ctx.crypto.*` | HMAC、SHA-256、亂數與雜湊工具 | Web Crypto API (`crypto.subtle`) 或 Node `node:crypto` | Node `node:crypto` 或 Python 標準庫 `hashlib` / `hmac` |
| `ctx.csv.export(rows, filename, columns)` / `ctx.response.*` | 控制回傳狀態碼、自訂下載檔案或 CSV 匯出 | 直接回傳 `new Response(csvBody, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": ... } })` | 捕捉 `ctx._file_data` / `ctx._response_data` 並轉為對應 HTTP Response |
| `ctx.ai.complete(...)` / `list_models()` / `get_job()` | 呼叫舊版 AI Hub 文字生成或非同步文件工作 | 綁定 `[ai] binding = "AI"` 呼叫 `env.AI.run(...)`，部署後確認 [Gateway 別名和授權](./data-and-jobs.md#secret外部-api-與-ai)。非同步長任務搭配 `[queues]` 或 `[[workflows]]` | 若舊 Action 使用，需橋接至 `env.AI.run` 或外部 LLM API Secret |
| `ctx.erp.*` / `ctx.approval.*` / `ctx.knowledge.*` / `ctx.messaging.*` / `ctx.mcp.*` | 舊版單體 ERP 交易、簽核、知識庫、訊息中心、桌面 MCP | **無內建對應後端**，先[確認替代方案](./assessment.md#缺少對應後端時停止) | 預設應明確報錯（`501 Not Implemented`），不可靜默吞掉或回傳假成功 |

---

## 2. 前端呼叫之舊版 `/api/v1/*` 路由對照表

當保留舊版前端原始碼（策略 B）或逐步重構前端時，以下是舊版 SPA 會呼叫的端點與新平台對應方式：

| 舊版前端路徑 | 用途 | `aigo-rs` Worker 處理方式 |
| --- | --- | --- |
| `GET/POST /api/v1/auth/me`、`/api/v1/me` | 取得當前登入的內部成員資訊、角色與權限 | 讀取 `aigo-gateway` 注入的 `x-aigo-user-id`、`x-aigo-tenant-id`、`x-aigo-roles`、`x-aigo-teams` 組裝回傳 |
| `POST /api/v1/custom-app-auth/{slug}/{login,register,refresh,logout}`、`GET .../me` | 外部 App (`access_mode = "external"`) 終端使用者登入與憑證刷新 | 由外部 App 的 Worker 自行處理（查詢 `_aigo_app_users` 的 bcrypt 雜湊、簽發 Bearer JWT/HMAC token） |
| `POST /api/v1/actions/apps/{app_id}/run/{name}` | 內部模式執行 Action | 驗證內部身分後執行對應 TS handler 或 Python `execute(ctx)` |
| `POST /api/v1/ext/actions/run/{name}` | 外部模式執行 Action | 驗證外部 App Bearer Token（若 `allow_anonymous_access` 則允許匿名）後執行 Action |
| `GET/POST /api/v1/proxy/{app_id}/{table}`、`POST .../query`、`PATCH/DELETE .../{id}` | 內部前端透過 App Data Proxy 讀寫表 | 驗證 `app_id`、內部身分與 `refs[table]` 欄位／動作權限後查詢 `env.DB` |
| `/api/v1/ext/data/{table}*`、`/api/v1/pub/data/{table}*` | 外部登入用戶／匿名公開前端讀寫表 | 強制檢查 `is_end_user_accessible`（`/pub` 另檢查 `is_public_readable` 且僅限讀取） |
| `GET /api/v1/data-center/tables`、`/api/v1/data-center/tables/{key}/records*` | Data Center 分頁與篩選 CRUD | 僅列出與操作該 App `refs` 授權範圍內的表，維持 `{ items, total, page, page_size }` 格式 |
| `/api/v1/storage/*`、`/api/v1/ext/storage/*`、`/api/v1/files/*` | 檔案上傳、取得簽署網址與讀取圖片 | 讀寫 `env.FILES` (R2 Bucket) 與檔案 metadata 表 |
| `/api/v1/data/objects/*`、`/api/v1/data/records/*` | 舊版 Custom Objects 介面 | 若仍有使用，對應至遷移後的物件資料表；否則回傳明確錯誤 |
| `/api/v1/open/*` | 供外部或 Hosted Service 以 API Key 呼叫的 Open API | 部署獨立的 `open-api` Worker，以 Project Secret 驗證 `Authorization: Bearer` 或 `X-API-Key` |

---

## 3. Cron 時區與表達式換算速查

舊版排程以租戶時區（常見為 `Asia/Taipei`, UTC+8）儲存，`wrangler.toml` 的 `[triggers] crons` **固定為 UTC**：

```toml
compatibility_flags = ["aigo_standard_cron"]

[triggers]
crons = [
  "0 1 * * *",    # Asia/Taipei 每日 09:00 -> UTC 01:00
  "30 18 * * 0",  # Asia/Taipei 每週一 (1) 02:30 -> UTC 週日 (0) 18:30（跨日退一天！）
]
```

- **跨日退位規則（以 UTC+8 為例）**：
  - `utc_hour = (local_hour - 8 + 24) % 24`
  - 若 `local_hour < 8`：
    - `weekly`：`utc_weekday = (local_weekday + 6) % 7`（0=週日 .. 6=週六，需啟用 `aigo_standard_cron`）
    - `monthly`：若原排程為每月 1 日凌晨（如 1 日 02:00），退回前月最後一日無法以單純日期數字固定表達，可改用 `L` 語法（如 `0 18 L * *`）或每日 `0 18 * * *` 並在程式內檢查隔日是否為台北時間每月 1 日。
- **`every_n_minutes`**：
  - 若 `n < 60` 且 `60 % n === 0`：`*/n * * * *`
  - 若 `n % 60 === 0` 且 `24 % (n / 60) === 0`：`0 */(n/60) * * *`
  - 其他（例如 `n = 45` 或 `n = 90`）：5 欄 Cron 會在整點／午夜重置週期，不等價於 epoch 連續間隔；請改用高頻 Cron + 資料庫鎖／時間戳，或 Durable Object `setAlarm(Date.now() + n * 60_000)`。

---

## 4. `aigo-rs` Worker 環境對遷移的關鍵細節

1. **Managed PostgreSQL (`env.DB.query`) 型別行為**：
   - `env.DB.query(sql, params)` 透過 `aigo-worker-host` `/rpc/v1/db/{binding}/query` 執行，回傳 JSON 反序列化後的物件陣列（`Array<Record<string, unknown>>`）。注意日期時間、UUID、`numeric`/`bigint` 經 JSON 傳輸後的字串／數值型別，確保與舊版前端或 Python `Decimal` / `datetime` 預期格式一致。
2. **Cookie 與標頭**：
   - 現行 `aigo-rs` Runner 支援回傳單一或多個 `Set-Cookie` 標頭，並支援 `Headers.getAll("Set-Cookie")`。注意帶有 `Set-Cookie`（且非 `public`/`immutable`）的回應不會寫入共享 Cache。
3. **Bundle 打包限制**：
   - `aigo deploy` 靜態追蹤專案內的相對匯入與已安裝的 `node_modules` 套件。
   - Worker 不設單檔或整包的固定大小上限。估算儲存用量時要計入二進位檔案的 Base64 編碼與 JSON 格式開銷。
   - 專案目錄內的 `.env*` 與 `.dev.vars*` 會自動從上傳 Bundle 排除；任何符號連結（symlink）或跳出專案根目錄的路徑都會被拒絕。

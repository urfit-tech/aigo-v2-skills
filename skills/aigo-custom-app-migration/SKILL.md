---
name: aigo-custom-app-migration
description: >-
  將舊版 AI-GO 的 Custom App（Builder App：React SPA + Python Actions execute(ctx) +
  Data Center 資料表參照 + Custom Objects + Crons + Storage + Egress + Custom App Auth）
  遷移至 aigo-rs Worker。當使用者要求搬遷、改寫或相容執行舊版 AI-GO Custom App / Builder App
  到 aigo-rs Worker 時啟用此技能。
metadata:
  version: "0.4.0"
---

# 從 AI-GO Custom App 遷移至 `aigo-rs` Worker

<!-- aigo-skills:shared:begin -->
> **技能版本 0.4.0**（本區塊由 `scripts/sync_shared.py` 產生，不要手改）。
>
> 1. **更新檢查**：本技能目錄下有 `scripts/check_update.py` 時，開始前先執行 `python scripts/check_update.py`（macOS、Linux 用 `python3`；路徑相對於本技能的目錄，不是目前的工作目錄）。沒有輸出就繼續；回報已更新時重新讀取本檔；其他訊息照訊息寫的做，訊息說可以先繼續就繼續。
> 2. **確認用對技能**：需求符合下列任一列時改用該技能。
>
>    | 要做的事 | 技能 |
>    | --- | --- |
>    | 第一次在這台電腦使用：還沒有可用的 aigo CLI 或登入狀態，或 aigo login 失敗 | `aigo-getting-started` |
>    | 用 CLI 與 kubectl 維運運作中的叢集：診斷、部署、通道、Catalog 匯出套用 | `aigo` |
>    | 在 Linux 主機或既有 Kubernetes 叢集安裝 AI-GO | `aigo-install` |
>    | 查 aigo 指令、旗標與執行前的安全守則 | `aigo-cli` |
>    | 開發、設定或除錯 Worker 與 Bindings | `aigo-worker-guide` |
>    | 決定用 Worker、Container Service、Catalog 範本或 Blueprint | `aigo-worker-vs-service` |
>    | 把疑似平台缺陷或文件缺口回報給 AI GO 開發團隊 | `aigo-issue-report` |
> 3. **疑似平台問題**：不要自行開 GitHub issue，改用 `aigo-issue-report`。
<!-- aigo-skills:shared:end -->

本技能指導如何將舊版 AI-GO 平台的 **Custom App**（程式碼模型為 `CustomApp`，舊版後期介面稱「Builder App」）完整遷移至 `aigo-rs` 的 **Worker** 執行環境。

## 0. 先釐清舊平台應用類型（避免選錯搬遷目標）

舊版 AI-GO 有兩條截然不同的應用產品線，動手前先檢查原始碼結構：

| 舊平台模型 | 舊版繁中 UI 名稱 | 原始碼特徵 | `aigo-rs` 目標工作負載 |
| --- | --- | --- | --- |
| **`CustomApp`** | Builder App（早期亦稱 Custom App） | `src/main.tsx`（或 `App.tsx`）React SPA + `actions/*.py`（`def execute(ctx):`）+ `actions/manifest.json` + 資料表參照 `refs` | **Worker**（依本技能流程執行） |
| **`HostedApp`** | 自訂 App | 任意語言 repo、Dockerfile 或 zbpack 建置之獨立容器服務 | 先依 `aigo-worker-vs-service` 評估；通常部署為 **Container Service**（若呼叫 `/api/v1/open/*` 則另對接資料 API） |

---

## 1. 盤點來源資產與相依清單

開始寫碼前，先掃描匯出目錄或來源儲存庫，產出完整的遷移清單：

1. **前端呼叫面 (`src/**/*.{ts,tsx,js,jsx}`)**：
   - 確認入口檔（`src/main.tsx` 或 `src/App.tsx`）。
   - 搜尋讀取的頁面全域變數：`__API_BASE__`、`__APP_ID__`、`__APP_SLUG__`、`__APP_TOKEN__`、`__IS_EXTERNAL__`、`__IS_AUTHENTICATED__`、`__PUB_API_BASE__`、`__CUSTOM_APP_ROOT__`。
   - 搜尋所有呼叫的舊後端路由（`/proxy/`、`/data-center/`、`/actions/`、`/ext/`、`/storage/`、`/files/`、`/data/objects`、`/custom-app-auth/`、`/auth/me`），並比對前端硬編碼的資料表名是否都在授權清單內。
2. **Python Actions (`actions/*.py`、`actions/manifest.json`、`actions/requirements.txt`)**：
   - 提取所有 `ctx.<module>.<method>` 呼叫（完整映射表見 [`references/ctx-and-routes-mapping.md`](./references/ctx-and-routes-mapping.md)）。
   - 檢查第三方套件依賴（如 `httpx`、`tzdata`、`cryptography`、`pillow`、`pypdf` 或原生 C 擴充）。
3. **平台設定與中繼資料（如 `_migration_meta.json` 或舊庫匯出）**：
   - **資料表參照 (`refs` / `app_data_references`)**：`table_name`、`published_columns`、`published_permissions`（`select` / `insert` / `update` / `delete`）、`is_public_readable`、`is_end_user_accessible`，以及是否仍使用舊 JSONB `custom_objects`。
   - **存取模式 (`access_mode`)**：`internal`（租戶內部成員）、`external`（外部終端用戶，區分 `allow_anonymous_access` 與既有 `custom_app_users` 帳號）、`self_built`（隨附整合／Open API）。
   - **排程 (`crons`)**：`active`、`schedule_kind`、`schedule_fields`、`timezone`、`action_name`、`params`。
   - **密鑰與外部連線**：`secret_keys`（僅記錄鍵名，勿將密鑰明文寫入檔案）與 `published_egress_service_ids`（目標 `base_url`、`auth_type`、`allowed_methods`、`allowed_path_prefix`、`timeout_ms`）。

### 遇到舊平台單體專屬模組時先停下來確認

`aigo-rs` 是純粹的雲端部署與權限底座，**不內建舊版單體 ERP 引擎**。若掃描發現下列呼叫，必須向使用者列出並確認替代方案（改寫為資料庫查詢、改串外部 API，或回傳 `501` JSON），不可偽造假實作：

- `ctx.erp.*`（訂單、發票、付款沖銷、薪資單等 ERP 交易動作）
- `ctx.approval.*`（舊簽核引擎）
- `ctx.knowledge.*`（舊企業知識庫檢索）
- `ctx.messaging.*` / `/api/v1/messaging/*`（舊通訊中心）
- `ctx.mcp.*` / `/api/v1/cowork/*`（舊桌面 Cowork 任務觸發）

---

## 2. 選擇遷移架構策略

依應用數量、Python Action 規模與後續維護計畫選擇其一：

| 評估維度 | 策略 A：原生重構（TypeScript/ESM Worker + Bindings） | 策略 B：相容層搬遷（Compat Runtime + Pyodide） |
| --- | --- | --- |
| **適用情境** | 單一或少數核心應用、希望長期演進、移除歷史包袱 | 大量遺留應用整批搬遷、數萬行 Python Actions、要求前端零修改 |
| **前端處理** | 以 Vite / esbuild 建置至 `public/`，由 `[assets]` 原生託管 SPA；逐步改呼乾淨的 `/api/*` | 前端原始碼零修改，`esbuild` 打包並於 `index.html` 注入 `window.__API_BASE__` 等全域變數 |
| **Action 執行** | 將 `actions/*.py` 改寫為 TypeScript 路由／函式，直接呼叫 `env.DB`、`env.FILES`、`env.AI`、`fetch` | 在 Worker 內建 `/api/v1/*` 相容路由，以 `worker_threads` + Pyodide 原碼執行 `actions/*.py` |
| **Bundle 體積與冷啟動** | 極小（通常 < 2 MiB）、啟動最快、記憶體極省 | 含精簡 Pyodide 與 `.whl`（需嚴控在 50 MiB 上限內），冷啟動約 1 秒、RSS 約 155–235 MB |

---

## 3. 核心能力遷移實作規範

### 3.1 靜態前端 SPA 與 Assets 設定

- **策略 A（原生 `[assets]` SPA）**：`aigo-rs` 原生支援 `not_found_handling` 與 `run_worker_first`（不支援 `_headers` 與 `_redirects`）：
  ```toml
  name = "crm-portal"
  main = "src/worker.ts"
  compatibility_date = "2026-01-01"
  compatibility_flags = ["aigo_standard_cron"]

  [assets]
  directory = "./public"
  binding = "ASSETS"
  not_found_handling = "single-page-application"
  run_worker_first = ["/api/*"]
  ```
- **策略 B（相容層自控 HTML 注入與 Fallback）**：若需動態在 `index.html` 注入使用者資訊或登入攔截腳本，在 `wrangler.toml` 僅設定 `assets = { directory = "public", binding = "ASSETS" }`，由 `fetch()` 先攔截 `/api/v1/*`，其餘請求呼叫 `env.ASSETS.fetch(request)`，當非 API 的 `GET`/`HEAD` 回傳 `404` 時再改取 `/index.html` 回傳。

### 3.2 身分驗證與存取模式 (`access_mode`)

1. **`internal`（內部員工應用）**：
   - 部署時啟用 `--access-gated`（並在路由或 Blueprint 設定 `allowed_teams`）。
   - `aigo-gateway` 會自動清除任何外部偽造的 `x-aigo-*` 標頭，通過平台登入驗證後注入：
     - `x-aigo-user-id`、`x-aigo-tenant-id`
     - `x-aigo-roles`（逗號分隔）、`x-aigo-teams`（逗號分隔）
     - `x-aigo-aal`（驗證等級 `1`/`2`/`3`）、`x-aigo-signature`
   - **帳號 ID 對齊注意**：新平台 `x-aigo-user-id` 與舊資料庫內的 `user_id` / `permissions` 可能不同。若舊程式檢查細粒度 permission 字串（如 `sale.write`、`builder.access`），需在 Worker 設定中建立角色對權限映射或新舊使用者映射表。
2. **`external`（外部客戶／終端使用者應用）**：
   - **切勿**開啟 `--access-gated`（平台 IAP 門禁僅供租戶內部帳號登入，會擋住外部終端用戶）。
   - 在 Worker 內實作應用專屬帳號驗證（例如對應舊 `/api/v1/custom-app-auth/{slug}/{login,register,refresh,logout,me}`）：
     - 匯入舊 `custom_app_users` 的 `password_hash`（bcrypt 格式），在 Worker 內以純 JS `bcryptjs` 驗證，讓既有外部用戶免重設密碼無縫登入。
     - 簽發短期 HMAC/JWT Access Token 與 Refresh Token（使用 Project Secret 如 `APP_AUTH_KEY`）。
     - 若 `allow_anonymous_access = true`，未帶 Bearer Token 的請求僅開放 `is_public_readable` 資料表查詢與允許匿名的功能。

### 3.3 資料中心資料表 (`refs`)、Custom Objects 與權限邊界

- **資料庫選型**：
  - **多應用共用業務表（最常見）**：將舊租戶 Postgres 資料表匯入同一個 `aigo-rs` Project 的受管 PostgreSQL，所有相關 Worker 在 `wrangler.toml` 綁定同一個 `[[databases]]`：
    ```toml
    [[databases]]
    binding = "DB"
    database = "tenant-data"
    ```
    在 Worker 內以 `const rows = await env.DB.query("SELECT id, name FROM customers WHERE id = $1", [id]);` 查詢（回傳資料列陣列）。
  - **查詢結果有上限**：受管 PostgreSQL 單次查詢最多回 10,000 列、8 MiB，超過整個查詢失敗。舊 App 若一次讀很多列，或每列帶長文字欄位，搬過來後會在上線時才出錯；盤點時把這類查詢找出來，改成只選需要的欄位並縮小分頁（細節見 `aigo-worker-guide` 的 Bindings 參考第 3 節）。
  - **單一應用獨立資料**：無跨應用共用需求時，亦可改用 `[[d1_databases]]`（SQLite + S3 WAL）搭配 `aigo d1 migrations apply`。
- **必須在 Worker 內補回欄位與讀寫權限檢查**：
  - 舊平台的 `/proxy`、`/data-center` 與 `ctx.db` 由中央後端強制檢查 `app_data_references`；在 `aigo-rs` 中，`env.DB` 對該專案資料庫具備完整 SQL 權限。
  - 遷移後的 Worker **必須**在伺服器端依 `published_columns` 過濾可讀寫欄位、依 `published_permissions` 限制 `select`/`insert`/`update`/`delete`、在外部端點檢查 `is_end_user_accessible`（匿名時檢查 `is_public_readable`），且**一律使用參數化查詢**（Postgres `$1, $2` 或 D1 `?`），嚴禁字串拼接欄位名以外的使用者輸入。
  - 若 Worker 自建內部管理表（如 `_aigo_app_users`、`_aigo_files`、`_aigo_blobs`），必須在通用資料表路由與 `ctx.db` 中明確封鎖 `_aigo_` 前綴，防止被前端或 Action 繞過讀寫。

### 3.4 檔案儲存 (`ctx.storage` / `/storage/*` / `/files/*`)

- 在 `wrangler.toml` 宣告共用或專屬的 R2 Bucket：
  ```toml
  [[r2_buckets]]
  binding = "FILES"
  bucket_name = "project-files"
  ```
- 原生 R2 支援 `put`、`get`、`head`、`delete`、`list`、`createMultipartUpload` 與 `onlyIf` 原子條件寫入（自動 8 MiB 分塊，單次上限 `5 GiB - 5 MiB`）。
- 若舊應用依賴 `file_id` 與簽署下載網址（`ctx.storage.url(file_id, expires_in)`），在資料庫建立檔案索引表紀錄 `file_id -> r2_key, filename, mime_type, size`，並以 Project Secret 產生帶過期時間的 HMAC 簽署路由由 Worker 串流回傳 `R2Object.body`。

### 3.5 排程 (`crons`) 時區換算與星期編號陷阱

舊平台排程通常帶有本地時區（如 `Asia/Taipei`），遷移至 `wrangler.toml` 的 `[triggers] crons` 時必須注意三件事：

1. **一律換算為 UTC**：例如 `Asia/Taipei` 每日 `02:30` 換算為 UTC 前一日 `18:30`；若為每週排程且當地時間 `< 08:00`，**星期也必須同步退一天**。
2. **明確指定星期編號規則**：
   - `aigo-rs` 預設依 Cloudflare 規則解讀數字星期（`1` = 星期日、`7` = 星期六）。
   - 若使用標準 UNIX Cron 星期編號（`0` 或 `7` = 星期日、`1` = 星期一 .. `6` = 星期六），**務必**在 `wrangler.toml` 加入：
     ```toml
     compatibility_flags = ["aigo_standard_cron"]
     ```
3. **非整除間隔排程**：舊版 `every_n_minutes` 若 `n` 無法整除 60（例如每 45 分鐘）且以 epoch 起算，無法用單一 5 欄 Cron 等價表示；應改為高頻 Cron 搭配資料庫上次執行時間判斷，或改用 Durable Object `alarm()`。
4. 在 Worker 匯出 `async scheduled(controller, env, ctx)`，依 `controller.cron` 分派對應工作。

### 3.6 Secrets、外部 API (`ctx.http.call`) 與 AI (`ctx.ai`)

- **Secrets**：切勿將密鑰放入 `wrangler.toml` 的 `[vars]`。本機開發寫入 `.dev.vars`（加入 `.gitignore`）；正式環境先建立 Project Secret（多 Worker 共用專案時建議以 `<WORKER_NAME>__<KEY>` 命名），部署時傳入名稱 `--secret <SECRET_NAME>`。
- **外部 HTTP (`ctx.http.call`)**：改用標準 `fetch(url, { signal: AbortSignal.timeout(ms), redirect: "manual" })`（注意 `aigo-rs` 預設外部 `fetch` 若需自動跟隨轉址要明確傳 `redirect: "follow"`）。若沿用舊 Action 動態路徑，保留 `allowed_methods`、`allowed_path_prefix` 與私網 IP（SSRF）阻擋。
- **AI 呼叫 (`ctx.ai.complete`)**：綁定 `[ai] binding = "AI"`，透過 `await env.AI.run(model, { messages }, { shape: "openai" })` 走平台 AI Gateway（本機可在 `.dev.vars` 設定 `OPENROUTER_API_KEY` 或 `ORANGE_AI_BASE_URL` + `ORANGE_AI_API_KEY`）。

### 3.7 策略 B 專用：在 Worker 內以 Pyodide 執行原 Python Actions 的硬約束

若採策略 B 直接執行原始 `actions/*.py`，必須遵守 `aigo-node22` 執行環境的實測限制（詳見 [`references/ctx-and-routes-mapping.md`](./references/ctx-and-routes-mapping.md)）：

- `aigo-node22` 沒有 `WebAssembly.Suspending` (JSPI)，但完整支援 `node:worker_threads`、`SharedArrayBuffer` 與 `Atomics.wait`。請將 Pyodide 跑在獨立 worker thread，讓同步的 `ctx.*` 透過 `SharedArrayBuffer` + `Atomics.wait` 阻塞等待主執行緒完成非同步 Binding RPC。
- Worker thread 內呼叫 `loadPyodide` **必須**自訂 `stdout` 與 `stderr` callback，否則預設寫入 fd 會拋出 `"fd" argument must be of type number`。
- **禁止**在 `wrangler.toml` 宣告 `[wasm_modules]` 載入 Pyodide（會觸發 Worker Wasm 預編譯錯誤）；將精簡版 Pyodide 與實際 `import` 到的 `.whl` 作為一般檔案或靜態資產隨 Bundle 讀取。
- **Bundle 大小硬上限**：`aigo deploy` 限制**單一檔案 ≤ 10 MiB**、**Bundle 總計 ≤ 50 MiB**，且不允許符號連結（symlink）。務必用靜態 import 掃描只打包該 App 實際用到的 wheels。

---

## 4. 驗證與上線檢核清單

1. **離線打包與靜態檢查**：
   ```sh
   aigo doctor -c wrangler.toml --json
   ```
   確認 `bundle.status` 為 `ok`，無無法解析的匯入或超過 10 MiB / 50 MiB 上限的檔案。
2. **本機開發與排程實測**：
   ```sh
   aigo dev -c wrangler.toml --test-scheduled
   ```
   - 開啟瀏覽器驗證 SPA 載入、前端深層路由重新整理（SPA fallback）、資料查詢與寫入。
   - 驗證未授權欄位／跨表讀寫會被正確拒絕（403/400）。
   - 若有 Cron，呼叫 `http://127.0.0.1:8787/__scheduled?cron=<encoded-cron>` 驗證 `scheduled()` 分派。
3. **部署前確認（必向使用者確認）**：
   - 確認目標 `--api-url`、`--project`、`--route-host`、是否加 `--access-gated`（`internal` 必加、`external` 不加），以及所有 `--secret` 名稱皆已在目標 Project 建立。
4. **正式部署與日誌驗收**：
   ```sh
   aigo deploy --project <project> -c wrangler.toml --route-host <app.example.com> --access-gated --secret <SECRET_A>
   aigo logs --project <project> --service <worker-name> --tail 100 --timestamps
   ```

## 5. 進階參考與可執行範本

- **若採策略 A（原生重構）建立 SPA + 受管 PostgreSQL + R2 簽署下載 + IAP 身分標頭與排程 Worker**：讀取 [`./examples/native-spa-pg/wrangler.toml`](./examples/native-spa-pg/wrangler.toml) 與 [`./examples/native-spa-pg/src/index.ts`](./examples/native-spa-pg/src/index.ts) 作為起始骨架。
- **若採策略 B（相容層 + Pyodide）需在 Node 22 `worker_threads` 內以 `SharedArrayBuffer` / `Atomics.wait` 同步執行原 `actions/*.py`**：讀取 [`./examples/compat-pyodide-bridge/wrangler.toml`](./examples/compat-pyodide-bridge/wrangler.toml)、[`./examples/compat-pyodide-bridge/src/engine.mjs`](./examples/compat-pyodide-bridge/src/engine.mjs) 與 [`./examples/compat-pyodide-bridge/src/python-thread.mjs`](./examples/compat-pyodide-bridge/src/python-thread.mjs)。
- **需要查詢舊版 `ActionContext` (`ctx.*`) 全方法、舊版 `/api/v1/*` 路由對照或 Cron 時區轉換公式時**：讀取 [`./references/ctx-and-routes-mapping.md`](./references/ctx-and-routes-mapping.md)。

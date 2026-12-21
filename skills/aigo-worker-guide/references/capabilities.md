# Worker 功能與限制

`aigo-rs` 提供相容 Cloudflare Workers 與 `wrangler.toml` / `wrangler.jsonc` 的開發體驗，底層在常駐的 **Node.js 22.16+（建議 22.19+ 或 24 LTS）+ WebAssembly** 容器執行，並由平台內建的 Rust 資料面（`aigo-gateway` + `aigo-worker-host`）直接提供有狀態 Bindings。

## 執行模型與核心約束

- **常駐容器 + S3 Bundle 快路徑**：每個 Worker 對應一個 Kubernetes `Deployment`（預設 1 副本，不縮容至 0；`CloudSaas` 模式強制套用 `gVisor` 沙箱）。部署時直接打包 ESM / TS / Wasm / 靜態資產上傳至平台物件儲存，**免跑 Dockerfile / BuildKit 映像建置**。
- **禁止指定 `image`**：Worker 一律使用平台受管的 `aigo-node22` Runner 映像；在 CLI、`aigo.toml` Blueprint 或 API 為 Worker 指定 `image` 會直接被拒絕（400）。
- Worker 的 **Bundle 不設單檔或整包的固定大小上限**。用 `aigo doctor -c wrangler.toml --json` 查看打包檔案數與編碼前的位元組數。二進位檔案轉成 Base64 後約增加三分之一，請預留儲存配額、上傳時間和解包空間。打包時仍會拒絕符號連結與跳出工作目錄的路徑。
- **設定檔探索順序**：省略 `-c` 時依序尋找 `wrangler.toml` → `wrangler.jsonc` → `wrangler.json`；單一 Worker 省略 `--env` 且未設 `main` 與 `assets` 時（如 Vite 外掛專案），`dev` 與 `deploy` 會自動讀取 `.wrangler/deploy/config.json`。

## 不支援或僅相容呼叫的項目

撰寫或移植 Cloudflare 設定檔時，請避開下列不支援項目。

- **設定檔會直接報錯拒絕**：頂層或環境內的 `image`（Worker 禁止指定容器映像）、`dispatch_namespaces`（僅本機 `dev` 模擬，部署拒絕）、`images`、`mtls_certificates`、`pipelines`、`vectorize`、`vpc_services`、`cloudchamber`、`pages_build_output_dir`、`site`、`legacy_assets`、`define`、`exports`、`text_blobs`、`data_blobs`、`streaming_tail_consumers`。
- **可載入但不保存外部資料（No-op）**：`analytics_engine_datasets`（接受 `writeDataPoint` 呼叫但不保存）、`ctx.tracing`（執行 span 回呼但不外送）、`request.cf`（僅含本機示範欄位，勿用於地理定位）。

## 功能速查

依任務查閱[各 Binding 的設定與 API](./bindings-reference.md)或[建置與執行環境](./runtime-and-wrangler.md)的對應章節。

### A. HTTP、網路、串流與靜態資產

| 功能 | 設定／入口 | 能力重點與限制 |
| --- | --- | --- |
| **HTTP / SSE / Streaming** | `export default { async fetch(req, env, ctx) }` | 支援 `ReadableStream` 作為 Request/Response body（免設 Node `duplex`）、`HTMLRewriter`、`URLPattern`、`EventSource`、`FixedLengthStream`、`Headers.getAll("Set-Cookie")`、`ctx.waitUntil()`。收到的請求與對外 `fetch` 預設 `redirect: "manual"`（需自動跟隨轉址時明寫 `redirect: "follow"`）。`Content-Encoding: gzip\|br` 自動壓縮（已壓縮內容傳 `encodeBody: "manual"`）。 |
| **WebSocket** | `new WebSocketPair()` / `ctx.acceptWebSocket()` | 支援標準無狀態 WebSocket 轉發與 Durable Object 跨副本休眠 WebSocket（關機或重載時回 `1012 Service Restart` 分批通知重連）。 |
| **Static Assets & SPA** | `[assets]` | 支援無 `main` 純靜態站或全端 SPA/SSR：`directory`、`binding = "ASSETS"`、`not_found_handling`（`"single-page-application"` \| `"404-page"` \| `"none"`）、`html_handling`、`run_worker_first`（`true` \| `false` \| `["/api/*"]`）與 `.assetsignore`。**不支援 `_headers` 與 `_redirects`**。 |
| **IAP 門禁身分標頭** | `aigo deploy --access-gated` | `aigo-gateway` 自動剝除外部偽造的 `x-aigo-*` 標頭，驗證登入後注入 `x-aigo-user-id`、`x-aigo-tenant-id`、`x-aigo-roles`、`x-aigo-teams`、`x-aigo-aal`、`x-aigo-signature`。 |
| **Outbound Proxy** | `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | 對外 `fetch()` 與 `cloudflare:sockets` 支援 HTTP/HTTPS/SOCKS5 代理（含帳密網址請走 Secret）；內部 Binding RPC 不套用此代理。 |

### B. 原生有狀態儲存 Bindings（由 `aigo-worker-host` 提供）

| Binding | `wrangler.toml` 區塊 | 能力重點與配額 |
| --- | --- | --- |
| **KV** | `[[kv_namespaces]]` | 支援 `get`（文字/JSON/ArrayBuffer/Stream 及批次陣列讀取）、`put`（`expiration` / `expirationTtl` / `metadata`）、`delete`、`list`（`prefix` / `limit` / `cursor`）。單筆 key + metadata + value 合計 **< 128 MiB**。 |
| **D1 (SQLite)** | `[[d1_databases]]` | SQLite + S3 WAL，支援 `prepare().bind().first()/all()/raw()/run()`、`batch()`、`exec()`。單次 RPC JSON 請求 **≤ 128 MiB**。只有 CloudSaas 限制每次查詢或整批結果 **≤ 24 MiB**。搭配 `aigo d1 execute` 與 `aigo d1 migrations list/apply`。 |
| **Managed PostgreSQL** | `[[databases]]` | `await env.DB.query("SELECT id, name FROM users WHERE id = $1", [id])` 查詢同專案的受管 PostgreSQL。平台不限制結果總列數或總位元組數，Worker 需容納完整陣列。詳見[連線與錯誤處理](./bindings-reference.md#3-managed-postgresql-databases)。 |
| **R2 物件儲存** | `[[r2_buckets]]` | 支援 `get`、`head`、`put`、`delete`、`list`、`createMultipartUpload`、範圍讀取與 `onlyIf` 跨 runner 原子條件寫入。原生自動 8 MiB 分塊，單次上傳或單一分段上限 **5 GiB - 5 MiB**；亦可透過 `AIGO_R2_<BUCKET>_S3_*` 改接外部 S3。 |
| **Durable Objects** | `[durable_objects]` + `[[migrations]]` | 繼承 `cloudflare:workers` 的 `DurableObject`。單一持有者 10 秒租約；提供按需分頁載入的 SQLite (`ctx.storage.sql`)、KV、transaction、`setAlarm()`/`alarm()`、RPC 方法、`ctx.facets` 子物件、`ctx.acceptWebSocket()` 跨副本休眠喚醒（單物件連線資料上限 512 KiB、單頁/快照 RPC 上限 2 MiB），以及 `env.NS.aigo.fork()` 整個物件複製。 |

### C. 非同步背景任務、排程、快取與多 Worker 協作

| 功能 | `wrangler.toml` 區塊／入口 | 能力重點 |
| --- | --- | --- |
| **Queues** | `[queues]` (`producers` / `consumers`) + `queue(batch, env, ctx)` | 支援批次傳送（單次合計 ≤ 32 MiB）、延遲投遞、`ack()`、`retry()`、`dead_letter_queue`、可超過 100 的 `max_retries` / `max_batch_size`（受 48 MiB 批次預算限制）與小數秒 `max_batch_timeout`。 |
| **Workflows** | `[[workflows]]` + `WorkflowEntrypoint` | 持久化多步驟工作流（`step.do`、`step.sleep`、`step.waitForEvent`），支援建立、暫停、繼續、終止、`restart({ from })` 與 1 MiB 自動分塊大狀態快照。外部副作用請放在可重試且冪等的 `step.do` 內。 |
| **Cron Triggers** | `[triggers] crons = [...]` + `scheduled(ctrl, env, ctx)` | UTC 時間執行；支援月份、星期名、`LW` 與第幾個星期。**數字星期預設依 Cloudflare `1=SUN..7=SAT`**；欲用標準 UNIX `0/7=SUN, 1=MON..6=SAT` 請加 `compatibility_flags = ["aigo_standard_cron"]`。設 `AIGO_CRONS=off` 可停用自動派送。 |
| **Rate Limiting & Cache** | `[[ratelimits]]` / `caches.default` | Rate Limit 支援 10 秒或 60 秒週期，同 Worker 同 namespace 共用 D1 計數。全域 `caches` 預設跨副本與重啟共用內部 D1（支援 `request.cf.cacheKey`，設 `AIGO_CACHE=off` 關閉）。 |
| **Service Bindings & RPC** | `[[services]]` | 同組 Worker 走 Node IPC + Cap'n Web（支援 `fetch`、`scheduled`、`queue`、具名 `WorkerEntrypoint` RPC stub、雙向串流）；遠端 Worker 走平台簽章授權與 `ctx.props`。 |
| **多 Worker 群組** | CLI 重複 `-c a/wrangler.toml -c b/wrangler.jsonc` | 同一部署執行多個互信 Worker（各用獨立 Node 程序），依各設定檔 `route`/`routes` 分派公開請求，未命中交給第一個 Worker。注意多 Worker `deploy` 不支援 `--env` 或 `--no-bundle`。 |
| **Tail Consumers** | `[[tail_consumers]]` + `tail(events, env, ctx)` | 收集 `fetch`、RPC、`scheduled`、`queue` 的日誌、例外與結果，先寫入內部 D1 再可靠重試投遞（預設保留 7 天，敏感標頭自動遮罩）。 |

### D. AI、外部服務與動態沙箱

| 功能 | `wrangler.toml` 區塊 | 設定與行為 |
| --- | --- | --- |
| [Workers AI](./workers-ai.md) | `[ai] binding = "AI"` | `env.AI.run(model, inputs, { shape })` 支援文字、SSE 串流、tool calling、JSON Schema 與 embeddings。部署後須設定平台 AI Gateway、模型別名與工作負載授權；本機設 `OPENROUTER_API_KEY` 或 `AIGO_AI_BASE_URL` + `AIGO_AI_API_KEY`（及選用 `AIGO_AI_MODELS`）。 |
| **Hyperdrive** | `[[hyperdrive]]` | 直連外部 PostgreSQL 或 MySQL（`env.HD.connectionString` / `connect()`）。部署以 Secret 提供 `AIGO_HYPERDRIVE_<BINDING>`；本機可用 `localConnectionString` 或 `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_<BINDING>`。 |
| **Email** | `[[send_email]]` | 寄信、轉寄與回覆使用專案的 `RESEND_API_KEY`。收信入口為 `POST /cdn-cgi/handler/email`，部署時以 `AIGO_EMAIL_INBOUND_SECRET` 驗證 Bearer 或 Basic。 |
| **Browser Rendering** | `[browser] binding = "BROWSER"` | 將 `AIGO_BROWSER_CDP_URL` 指向受信任的 Chromium CDP 端點，搭配 `@cloudflare/puppeteer` 操作頁面。 |
| **Sandbox & Worker Loader** | `[[containers]]` / `[[worker_loaders]]` | 支援 `@cloudflare/sandbox`、`ctx.container` 與動態載入 isolate，由本機 Docker（`AIGO_ISOLATE_IMAGE`）或獨立主機 `scripts/worker-isolate-provider.mjs`（支援 `docker`、`agentos`、`e2b`、`daytona`、`freestyle`）執行。 |
| **Secrets Store & Version** | `[[secrets_store_secrets]]` / `[version_metadata]` | Secrets Store 依 binding 名稱讀取環境變數；Version Metadata 提供 `id`、`tag`、`timestamp`。 |

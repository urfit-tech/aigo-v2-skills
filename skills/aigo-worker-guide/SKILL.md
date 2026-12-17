---
name: aigo-worker-guide
description: >-
  aigo-rs 中 Worker 的完整功能清單、wrangler.toml / wrangler.jsonc 設定規範與 Bindings 使用指南
  （涵蓋 HTTP/SSE/WebSocket、Assets SPA、KV、D1、Managed PostgreSQL databases、R2、Durable Objects、
  Queues、Workflows、Cron、Rate Limit、Shared Cache、Service RPC、多 Worker 群組、Tail、Workers AI、
  Hyperdrive、Email、Browser、Sandbox 與資料遷移）。當使用者在 aigo-rs 開發、設定、除錯或查詢
  Worker 功能時啟用此技能。
metadata:
  version: "0.4.0"
---

# `aigo-rs` Worker 功能清單與使用指南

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
>    | 決定用 Worker、Container Service、Catalog 範本或 Blueprint | `aigo-worker-vs-service` |
>    | 把舊版 AI-GO Custom App 遷移到 Worker | `aigo-custom-app-migration` |
>    | 把疑似平台缺陷或文件缺口回報給 AI GO 開發團隊 | `aigo-issue-report` |
> 3. **疑似平台問題**：不要自行開 GitHub issue，改用 `aigo-issue-report`。
<!-- aigo-skills:shared:end -->

`aigo-rs` 提供相容 Cloudflare Workers 與 `wrangler.toml` / `wrangler.jsonc` 的開發體驗，底層在常駐的 **Node.js 22.16+（建議 22.19+ 或 24 LTS）+ WebAssembly** 容器（OpenOrange `f57c807` 相容層）執行，並由平台內建的 Rust 資料面（`aigo-gateway` + `aigo-worker-host`）直接提供所有有狀態 Bindings。

## 1. 執行模型與核心約束

- **常駐容器 + S3 Bundle 快路徑**：每個 Worker 對應一個 Kubernetes `Deployment`（預設 1 副本，不縮容至 0；`CloudSaas` 模式強制套用 `gVisor` 沙箱）。部署時直接打包 ESM / TS / Wasm / 靜態資產上傳至平台物件儲存，**免跑 Dockerfile / BuildKit 映像建置**。
- **禁止指定 `image`**：Worker 一律使用平台受管的 `aigo-node22` Runner 映像；在 CLI、`aigo.toml` Blueprint 或 API 為 Worker 指定 `image` 會直接被拒絕（400）。
- **Bundle 體積硬上限**：單一檔案 **≤ 10 MiB**、整包總計 **≤ 50 MiB**，專案內不可包含跳出工作目錄的路徑或符號連結（symlink）。
- **設定檔探索順序**：省略 `-c` 時依序尋找 `wrangler.toml` → `wrangler.jsonc` → `wrangler.json`；單一 Worker 省略 `--env` 且未設 `main` 與 `assets` 時（如 Vite 外掛專案），`dev` 與 `deploy` 會自動讀取 `.wrangler/deploy/config.json`。

---

## 2. 功能清單總覽

各功能的詳細 `wrangler.toml` 語法與程式碼範例見 [`references/bindings-reference.md`](./references/bindings-reference.md)，執行期細節與限制見 [`references/runtime-and-wrangler.md`](./references/runtime-and-wrangler.md)。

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
| **D1 (SQLite)** | `[[d1_databases]]` | SQLite + S3 WAL；支援 `prepare().bind().first()/all()/raw()/run()`、`batch()`、`exec()`。單次 RPC JSON 請求 **≤ 128 MiB**；搭配 `aigo d1 execute` 與 `aigo d1 migrations list/apply`。 |
| **Managed PostgreSQL** | `[[databases]]` | `aigo-rs` 原生擴充，直接綁定同專案的受管 PostgreSQL：`await env.DB.query("SELECT * FROM users WHERE id = $1", [id])`，回傳資料列物件陣列。單次查詢結果上限 10,000 列、8 MiB，超過整個查詢失敗。 |
| **R2 物件儲存** | `[[r2_buckets]]` | 支援 `get`、`head`、`put`、`delete`、`list`、`createMultipartUpload`、範圍讀取與 `onlyIf` 跨 runner 原子條件寫入。原生自動 8 MiB 分塊，單次上傳或單一分段上限 **5 GiB - 5 MiB**；亦可透過 `ORANGE_R2_<BUCKET>_S3_*` 改接外部 S3。 |
| **Durable Objects** | `[durable_objects]` + `[[migrations]]` | 繼承 `cloudflare:workers` 的 `DurableObject`。單一持有者 10 秒租約；提供按需分頁載入的 SQLite (`ctx.storage.sql`)、KV、transaction、`setAlarm()`/`alarm()`、RPC 方法、`ctx.facets` 子物件、`ctx.acceptWebSocket()` 跨副本休眠喚醒（單物件連線資料上限 512 KiB、單頁/快照 RPC 上限 2 MiB），以及 `env.NS.orange.fork()` 整個物件複製。 |

### C. 非同步背景任務、排程、快取與多 Worker 協作

| 功能 | `wrangler.toml` 區塊／入口 | 能力重點 |
| --- | --- | --- |
| **Queues** | `[queues]` (`producers` / `consumers`) + `queue(batch, env, ctx)` | 支援批次傳送（單次合計 ≤ 32 MiB）、延遲投遞、`ack()`、`retry()`、`dead_letter_queue`、可超過 100 的 `max_retries` / `max_batch_size`（受 48 MiB 批次預算限制）與小數秒 `max_batch_timeout`。 |
| **Workflows** | `[[workflows]]` + `WorkflowEntrypoint` | 持久化多步驟工作流（`step.do`、`step.sleep`、`step.waitForEvent`），支援建立、暫停、繼續、終止、`restart({ from })` 與 1 MiB 自動分塊大狀態快照。外部副作用請放在可重試且冪等的 `step.do` 內。 |
| **Cron Triggers** | `[triggers] crons = [...]` + `scheduled(ctrl, env, ctx)` | UTC 時間執行；支援月份、星期名、`LW` 與第幾個星期。**數字星期預設依 Cloudflare `1=SUN..7=SAT`**；欲用標準 UNIX `0/7=SUN, 1=MON..6=SAT` 請加 `compatibility_flags = ["aigo_standard_cron"]`。設 `ORANGE_CRONS=off` 可停用自動派送。 |
| **Rate Limiting & Cache** | `[[ratelimits]]` / `caches.default` | Rate Limit 支援 10 秒或 60 秒週期，同 Worker 同 namespace 共用 D1 計數。全域 `caches` 預設跨副本與重啟共用內部 D1（支援 `request.cf.cacheKey`，設 `ORANGE_CACHE=off` 關閉）。 |
| **Service Bindings & RPC** | `[[services]]` | 同組 Worker 走 Node IPC + Cap'n Web（支援 `fetch`、`scheduled`、`queue`、具名 `WorkerEntrypoint` RPC stub、雙向串流）；遠端 Worker 走平台簽章授權與 `ctx.props`。 |
| **多 Worker 群組** | CLI 重複 `-c a/wrangler.toml -c b/wrangler.jsonc` | 同一部署執行多個互信 Worker（各用獨立 Node 程序），依各設定檔 `route`/`routes` 分派公開請求，未命中交給第一個 Worker。注意多 Worker `deploy` 不支援 `--env` 或 `--no-bundle`。 |
| **Tail Consumers** | `[[tail_consumers]]` + `tail(events, env, ctx)` | 收集 `fetch`、RPC、`scheduled`、`queue` 的日誌、例外與結果，先寫入內部 D1 再可靠重試投遞（預設保留 7 天，敏感標頭自動遮罩）。 |

### D. AI、外部服務與動態沙箱

| 功能 | `wrangler.toml` 區塊 | 設定與行為 |
| --- | --- | --- |
| **Workers AI** | `[ai] binding = "AI"` | `env.AI.run(model, inputs, { shape })` 支援文字、SSE 串流、tool calling、JSON Schema 與 embeddings。部署預設走平台 AI Gateway；本機設 `OPENROUTER_API_KEY` 或 `ORANGE_AI_BASE_URL` + `ORANGE_AI_API_KEY`（及選用 `ORANGE_AI_MODELS`）。 |
| **Hyperdrive** | `[[hyperdrive]]` | 直連外部 PostgreSQL 或 MySQL（`env.HD.connectionString` / `connect()`）。部署以 Secret 提供 `AIGO_HYPERDRIVE_<BINDING>`；本機可用 `localConnectionString` 或 `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_<BINDING>`。 |
| **Email** | `[[send_email]]` | 寄信、轉寄與回覆使用專案的 `RESEND_API_KEY`。收信入口為 `POST /cdn-cgi/handler/email`，部署時以 `AIGO_EMAIL_INBOUND_SECRET` 驗證 Bearer 或 Basic。 |
| **Browser Rendering** | `[browser] binding = "BROWSER"` | 將 `ORANGE_BROWSER_CDP_URL` 指向受信任的 Chromium CDP 端點，搭配 `@cloudflare/puppeteer` 操作頁面。 |
| **Sandbox & Worker Loader** | `[[containers]]` / `[[worker_loaders]]` | 支援 `@cloudflare/sandbox`、`ctx.container` 與動態載入 isolate，由本機 Docker（`AIGO_ISOLATE_IMAGE`）或獨立主機 `scripts/worker-isolate-provider.mjs`（支援 `docker`、`agentos`、`e2b`、`daytona`、`freestyle`）執行。 |
| **Secrets Store & Version** | `[[secrets_store_secrets]]` / `[version_metadata]` | Secrets Store 依 binding 名稱讀取環境變數；Version Metadata 提供 `id`、`tag`、`timestamp`。 |

---

## 3. 明確不支援或僅相容呼叫的項目

撰寫或移植 Cloudflare 設定檔時，請避開下列不支援項目：

- **設定檔會直接報錯拒絕**：頂層或環境內的 `image`（Worker 禁止指定容器映像）、`dispatch_namespaces`（僅本機 `dev` 模擬，部署拒絕）、`images`、`mtls_certificates`、`pipelines`、`vectorize`、`vpc_services`、`cloudchamber`、`pages_build_output_dir`、`site`、`legacy_assets`、`define`、`exports`、`text_blobs`、`data_blobs`、`streaming_tail_consumers`。
- **可載入但不保存外部資料（No-op）**：`analytics_engine_datasets`（接受 `writeDataPoint` 呼叫但不保存）、`ctx.tracing`（執行 span 回呼但不外送）、`request.cf`（僅含本機示範欄位，勿用於地理定位）。

---

## 4. 標準開發、測試與部署流程

### 步驟 1：建立專案設定與產生型別

```toml
name = "shop-api"
main = "src/index.ts"
compatibility_date = "2026-01-01"
compatibility_flags = ["aigo_standard_cron"]

[assets]
directory = "./public"
binding = "ASSETS"
not_found_handling = "single-page-application"
run_worker_first = ["/api/*"]

[[d1_databases]]
binding = "DB"
database_name = "shop-db"
database_id = "shop-db"

[[r2_buckets]]
binding = "BUCKET"
bucket_name = "shop-files"
```

將本機密鑰寫入 `.dev.vars`（勿進 Git，勿放 `[vars]`），再產生 TypeScript `Env` 型別：

```sh
aigo types
aigo types --check
```

### 步驟 2：套用 D1 Migration 與離線打包檢查

```sh
aigo d1 migrations apply DB
aigo doctor -c wrangler.toml --json
```

### 步驟 3：啟動本機開發伺服器

```sh
# 一般開發（預設監聽 127.0.0.1:8787，狀態存於 .aigo/）
aigo dev

# 開放 /__scheduled 測試 Cron，或使用機器可讀 JSON 事件流與動態埠號
aigo dev --test-scheduled
aigo dev --json --listen 127.0.0.1:0
```

### 步驟 4：部署至 `aigo-rs` 專案（或匯出獨立 Docker 目錄）

部署前先向使用者確認目標 `--project`、`--route-host`、是否啟用 `--access-gated`，並確保 `--secret` 引用的鍵名已存在於該專案的 Project Secrets：

```sh
# 正式部署（會依序執行 build.command -> 打包上傳 S3 Bundle -> plan -> apply）
aigo deploy --project shop -c wrangler.toml --route-host shop.example.com --secret STRIPE_KEY

# 離線匯出可獨立建置的 Docker 目錄（不連線控制面、不含 binding host）
aigo deploy --dry-run --outdir ./out
```

---

## 5. 進階參考與可執行範本

- **若要建立全端 SPA + D1 SQLite Migrations + Queue 非同步重試／死信佇列 + Workers AI + Rate Limit 專案**：讀取 [`./examples/fullstack-d1-queues/wrangler.toml`](./examples/fullstack-d1-queues/wrangler.toml)、[`./examples/fullstack-d1-queues/migrations/0001_init.sql`](./examples/fullstack-d1-queues/migrations/0001_init.sql) 與 [`./examples/fullstack-d1-queues/src/index.ts`](./examples/fullstack-d1-queues/src/index.ts)。
- **若要建立有狀態即時協作／房間服務（SQLite Durable Object + 直接 RPC + `ctx.acceptWebSocket` 休眠連線 + Alarm + `orange.fork`）**：讀取 [`./examples/durable-object-realtime/wrangler.toml`](./examples/durable-object-realtime/wrangler.toml) 與 [`./examples/durable-object-realtime/src/index.ts`](./examples/durable-object-realtime/src/index.ts)。
- **需要查詢各別 Binding 的 `wrangler.toml` 宣告、API 簽章、配額與 `error.status` / `error.problem` 錯誤處理時**：讀取 [`./references/bindings-reference.md`](./references/bindings-reference.md)。
- **需要查詢環境變數載入優先序、`[[rules]]` 模組規則、`/bundle` 與 `/tmp`、多 Worker 路由優先序或 `aigo migrate` 資料搬移時**：讀取 [`./references/runtime-and-wrangler.md`](./references/runtime-and-wrangler.md)。

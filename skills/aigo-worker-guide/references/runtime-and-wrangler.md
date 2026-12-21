# `aigo-rs` Worker 執行期、環境變數、多 Worker 與資料遷移細節

[環境變數與 Secrets](#1-本機與部署環境變數vars--secrets) · [模組規則、建置與檔案系統](#2-模組規則-rules建置-build-與檔案系統) · [多 Worker 路由](#3-多-worker-同部署群組multi-worker-groups) · [Durable Object 與 D1 資料搬移](#4-durable-object-類別演進與-d1--do-資料搬移) · [Sandbox 與 Worker Loader](#5-sandbox-與動態-worker-loader-配置)

## 1. 本機與部署環境變數（Vars & Secrets）

### 本機 `aigo dev` 載入優先序

1. 若存在 `.dev.vars.<env>`（指定 `-e/--env` 時）則優先讀取；否則讀取 `.dev.vars`。
2. 兩者皆不存在時，依序載入並覆蓋：`.env` → `.env.local` → `.env.<env>` → `.env.<env>.local`（支援 `${VAR}` 展開；設 `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false` 可關閉）。
3. 若 `wrangler.toml` 設定 `[secrets] required = ["KEY_A"]`，只載入列出的鍵與 `[vars]` 的鍵，缺項直接報錯。未設 `secrets.required` 時，只有明設 `CLOUDFLARE_INCLUDE_PROCESS_ENV=true` 才會匯入主機程序環境變數（`AIGO_*` 內部變數永不自動注入 Worker `env`）。
4. 環境檔中的值會覆寫 `[vars]`，但不會覆蓋同名的資源 Binding。CLI 不會將 `.env*` 或 `.dev.vars*` 打包上傳或印在 `aigo dev --print-config`。

### 正式部署 Secrets

- 正式部署密鑰**嚴禁**寫在 `wrangler.toml` 的 `[vars]`。
- 先在目標專案建立 Secret。部署時省略 `--secret` 會保留既有參照。若有指定，請逐一傳入要保留的完整清單。只有一個鍵時可用 `aigo deploy --project <proj> --secret STRIPE_SECRET_KEY`。只想解除全部參照時，核對影響後單用 `--clear-secret-refs`。
- 在 Worker 內可從 `env.STRIPE_SECRET_KEY` 或 `process.env.STRIPE_SECRET_KEY` 讀取；一般打包模式下 `process.env.NODE_ENV` 在本機預設為 `"development"`、正式部署為 `"production"`。

---

## 2. 模組規則 (`[[rules]]`)、建置 (`[build]`) 與檔案系統

### 模組匯入與自訂規則

- 預設支援直接 `import` TypeScript / ESM / CJS，以及 `.txt`、`.html`、`.sql`（字串）、`.bin`（`ArrayBuffer`）、`.wasm`（`WebAssembly.Module`）。
- 自訂 `[[rules]]` 支援 `Text`、`Data`、`CompiledWasm`、`CommonJS`、`ESModule`。同類型規則若未設 `fallthrough = true`，後續同類規則與預設規則不再套用：
  ```toml
  find_additional_modules = true

  [[rules]]
  type = "Text"
  globs = ["**/*.md", "**/*.tmpl"]
  fallthrough = true
  ```
- 可匯入 `cloudflare:workers`、`cloudflare:durable-objects`、`cloudflare:workflows`、`cloudflare:email`、`cloudflare:sockets`、`cloudflare:node`、`cloudflare:ai`、`cloudflare:br`、`cloudflare:vectorize`、`cloudflare:pipelines` 與 `@cloudflare/sandbox`。使用 `cloudflare:node` 時，`node:http` 建立的伺服器由程序內虛擬埠接收請求。

### 自訂建置 (`[build]`)

```toml
[build]
command = "bun run build"
cwd = "."
```

- `aigo dev` 啟動前與 `aigo deploy`（含 `--dry-run`）打包前執行一次 `build.command`，失敗即停止。`aigo doctor -c` 與 `aigo dev --print-config` 不執行建置。

### `node:fs` 虛擬／暫存路徑

- `/bundle`：**唯讀**。入口為 `/bundle/worker`；設 `find_additional_modules = true` 時可按原相對路徑讀取符合 `rules` 的額外檔案（預設從 `main` 所在子目錄掃描，若額外檔案位於專案根目錄其他子資料夾如 `actions/`，請一併設定 `base_dir = "."`）。
- `/tmp`：**可讀寫但非持久**。模組初始化、每次請求事件（含回應串流與 `waitUntil()` 期間）及每個存活的 Durable Object 各有獨立暫存子目錄，事件結束或物件回收即清除。

---

## 3. 多 Worker 同部署群組（Multi-Worker Groups）

對彼此信任的 Worker 重複傳入 `-c` 即可放入同一個本地工作階段或同一個部署單元：

```sh
aigo dev -c gateway/wrangler.toml -c auth/wrangler.jsonc -c jobs/wrangler.toml
aigo deploy --project edge -c gateway/wrangler.toml -c auth/wrangler.jsonc -c jobs/wrangler.toml
```

- **主從職責**：第一份設定檔決定部署名稱，並接收未命中任何 `route`/`routes` 的公開 HTTP/WebSocket 請求。每個同伴執行於獨立 Node.js 程序，經私有 Unix socket 轉交公開流量、經 Node IPC + Cap'n Web 執行 Service RPC。
- **路由比對優先序**：各設定檔的 `route` / `routes` 僅分派**已到達該部署**的請求（不會自動新增平台公開網域）。多規則同時命中時，優先順序為：完整主機名 > 較長主機名 > 較長路徑 > 完整路徑 > `-c` 傳入順序。
- **限制**：多 Worker `aigo deploy` 不支援 `--env` 與 `--no-bundle`，且部署群組只有第一個（主）Worker 可宣告 `tail_consumers`。

---

## 4. Durable Object 類別演進與 D1 / DO 資料搬移

### Durable Object `[[migrations]]`

- 類別首次建立使用 `new_sqlite_classes = ["Room"]`（每個 `tag` 必須非空且唯一）。
- 改名時**保留完整歷史**並新增一個 tag：
  ```toml
  [[migrations]]
  tag = "v1"
  new_sqlite_classes = ["Room"]

  [[migrations]]
  tag = "v2"
  renamed_classes = [{ from = "Room", to = "Channel" }]
  ```
  改名後既有資料仍存放在原儲存目標 `Room`；若需強制綁定既有目標可於 binding 明寫 `storage_id = "Channel"`。`deleted_classes` 僅退役綁定而不自動刪除底層資料。

### D1 與 Durable Object 資料匯入／遷移命令速查

| 情境 | 指令（預設針對本機 `.aigo`；遠端加 `--remote` 並設 `AIGO_BINDING_HOST_URL` + `AIGO_CAPABILITY_TOKEN_FILE`） |
| --- | --- |
| 執行單次 D1 SQL 或檔案 | `aigo d1 execute DB --command "SELECT count(*) FROM users" --json` / `aigo d1 execute DB --file seed.sql` |
| 套用 `migrations/*.sql` | `aigo d1 migrations list DB` → `aigo d1 migrations apply DB --dry-run` → `aigo d1 migrations apply DB` |
| 從 SQL 檔匯入 D1（可續傳） | `aigo migrate d1 DB --file export.sql --dry-run` → `aigo migrate d1 DB --file export.sql` |
| 從 Cloudflare D1 離線匯入 | 設 `CLOUDFLARE_ACCOUNT_ID` 與 `CLOUDFLARE_API_TOKEN` 後執行 `aigo migrate d1 DB --cloudflare` |
| 匯入 SQLite Durable Objects | `aigo migrate prepare --exporter export-object.mjs` 於來源匯出 JSONL 後，執行 `aigo migrate backfill BINDING --file objs.jsonl` |
| 凍結寫入並線上切換 D1 / DO | `aigo migrate d1 DB --prepare` 包裝兩端後，執行 `aigo migrate d1 DB --url https://target.example.com --cloudflare` 與 `aigo migrate backfill --url ...` |

---

## 5. Sandbox 與動態 Worker Loader 配置

當 Worker 使用 `@cloudflare/sandbox`、`ctx.container`（`[[containers]]`）或動態 `[[worker_loaders]]` 時：

- **本機開發**：設定 `AIGO_ISOLATE_IMAGE=<本地受信任 Node 22 映像>`，由本機受限 Docker 執行（`/workspace` 於正常關機時壓縮保存至 `.aigo/sandboxes/`，最多 8 個並行實例）。
- **獨立執行主機**：在隔離主機啟動 `node scripts/worker-isolate-provider.mjs`（透過 `AIGO_SANDBOX_PROVIDER` 選擇 `docker`、`agentos`、`e2b`、`daytona` 或 `freestyle`，並設定 `AIGO_ISOLATE_TOKENS` JSON 陣列）；Worker 端僅透過 Project Secret 掛載 `AIGO_ISOLATE_URL` 與 `AIGO_ISOLATE_TOKEN_<WORKER_NAME>`（或 `AIGO_ISOLATE_TOKEN`），絕不將供應商 API Key 或 Docker socket 放進 Worker 容器。

---
name: aigo-worker-vs-service
description: >-
  在 aigo-rs 平台評估與選擇工作負載類型（Worker、Container Service、受管資料庫 Managed Database、
  Catalog 應用範本或混合 aigo.toml Blueprint 架構）。當使用者詢問「該用 Worker 還是 Service」、
  規劃瀏覽器與桌面自動化要用個人電腦、Box 或 App、設計新系統部署架構，或遷移既有專案至 aigo-rs 時啟用此技能。
---

# 如何在 `aigo-rs` 中選擇 Worker 與 Container Service

## 瀏覽器與桌面自動化

先確認使用哪個帳號、是否需要人操作畫面、執行時段和分享對象。只規劃時，直接說明選擇依據，無須登入或部署。

| 需求 | 建議 | 執行條件 |
| --- | --- | --- |
| 本機檔案、桌面程式、既有瀏覽器登入 | 個人電腦 | 保持開機、喚醒、連線與登入。休眠或登出可能中斷工作。 |
| 和個人資料分開的 Linux 桌面 | Box | 在 Box 內用專用帳號另行登入。暫停會停止工作。 |
| 定期呼叫已授權的 API，無人值守 | App | 使用 Worker 排程或容器 CronJob，設定最小權限的服務憑證。App 不會沿用瀏覽器登入。 |

- 若需在 Box 開啟瀏覽器，先試開空白頁。若叢集不允許 Chromium 啟動沙箱，請保留沙箱並改用支援的電腦或已授權的 API。
- 需要驗證碼或兩步驟驗證時，由本人在受信任的畫面完成。不要索取密碼、驗證碼或瀏覽器登入資料。每次都要驗證的工作需安排人員接手。
- 電腦與 Box 可用 Bot 排程觸發，先確認執行時可用。共用同一畫面的操作要錯開，另檢查成員額度。App 要限制並行數，避免重試時重複寫入。核對執行紀錄並測試失敗和漏跑通知。
- 分享電腦可能讓其他人的對話讀取檔案、使用已登入帳號和消耗訂閱額度。「設定 → 電腦 → 管理存取權」可指定成員「使用」。全員共用包含之後加入的人。成員在「新對話」選擇共用執行環境。邀請加入對話可在確認後同時開放電腦。移出對話後，還要關閉全員共用、核對保留名單並將該成員設為「無存取權」。

## App 工作負載

在 `aigo-rs` 中，**Worker** 與 **Container Service** 底層皆以常駐的 Kubernetes `Deployment` 執行（預設 1 副本，Worker 不會每次請求從零冷啟動，且兩者皆支援 `aigo-gateway` 公開網域與 `--access-gated` IAP 門禁）。

兩者的真正分界在於 **建置與發布管道、語言與系統套件自由度、原生內建有狀態 Bindings，以及容器級網路／磁碟控制權**。

選定 Container Service 後，先確認租戶允許的映像來源。Free（`cloud_saas`）不支援 Service 原始碼建置，包含 `aigo up` 和 Git 建置。先確認是否允許使用可拉取的現成映像。Dedicated（`managed_dedicated`）和自架（`self_hosted`）支援原始碼建置，自架上傳目錄需持久化物件儲存。若要限制建置可用的機密鍵名，請選擇能在規劃時指定鍵名的流程，勿直接使用 `aigo up`。

---

## 1. 核心能力與限制對照表

| 評估維度 | Worker (`wrangler.toml` / `wrangler.jsonc`) | Container Service (`--service` / `aigo up` / `--compose`) |
| --- | --- | --- |
| **執行環境** | 平台固定的受管 `aigo-node22` 映像（Node.js 22.16+ + WebAssembly）；**禁止自訂 `image`** | 任意 OCI 容器映像（Dockerfile、Railpack 自動建置或現成 Registry Image） |
| **支援語言與原生依賴** | JavaScript / TypeScript / ESM / CJS / WebAssembly（無法 `apt install` 系統執行檔或編譯原生 C++ addon） | **任意語言與系統環境**（Rust、Go、Python C-ext / PyTorch、Java、FFmpeg、LibreOffice、Chromium 等） |
| **部署管道與速度** | **S3 Bundle 快路徑**：直接打包原始碼與靜態資產上傳物件儲存，免跑容器映像建置，秒級發布 | **OCI 映像管道**：拉取既有 Image，或經叢集內 BuildKit / Railpack 建置完成後再 Rollout |
| **產物大小** | 不設單檔或整包的固定上限，須預留儲存配額與 Pod 解包空間 | 依 OCI Registry 與節點磁碟容量而定（適合大型框架與系統依賴） |
| **網路接入協定** | L7 **HTTP / SSE / WebSocket**（經 `aigo-gateway`） | L7 HTTP / SSE / WebSocket，**另支援開放公網 L4 TCP / UDP 連接埠**（`aigo ports open`，需 AAL3） |
| **檔案系統與持久化磁碟** | `/bundle` 唯讀、`/tmp` 事件級暫存（無持久化磁碟卷） | **支援掛載持久化儲存卷 (`volumes` / PVC)**，可指定 `mount_path` 與 `size_gb` |
| **內建有狀態與平台能力** | **開箱即用**：KV、D1 (SQLite)、Managed Postgres (`[[databases]]`)、R2、Durable Objects（單一持有者租約 + 休眠 WS + Alarm）、Queues、Workflows、Rate Limit、跨副本 Cache、Assets SPA、Workers AI | 無注入式 JS Bindings；透過環境變數／`secret_refs` 連線同專案受管資料庫（Postgres / Valkey / MySQL / MariaDB）或外部服務 |
| **排程與非同步任務** | 原生 `[triggers] crons` (`scheduled()`)、`[queues]` (`queue()`)、DO `alarm()`、`[[workflows]]` | 容器內自行執行背景 worker / scheduler，或搭配外部佇列 |
| **容器參數控制** | 僅控制 `replicas`、路由與 `secret_refs` | 完整控制 `command`、`args`、CPU/Memory `resources`、Liveness/Readiness `probes`、`depends_on` |
| **Git CI/CD 整合** | 本機或外部 CI 執行 `aigo deploy` 打包上傳 | 內建 **Git Deploy Key + Webhook + 60 秒分支輪詢**自動建置，支援 `aigo git deploy-build` 指定歷史 Build 部署 |
| **本機開發體驗** | `aigo dev` 原生模擬所有有狀態 Bindings（狀態存於 `.aigo/`，免裝 Docker） | 本機 Docker / `docker compose` 或直接執行語言 toolchain，再以 `aigo up` 上傳建置 |

---

## 2. 五步快速選型決策流程

依序回答以下五個問題，命中即定案：

1. **這是資料庫、快取或現成開源軟體嗎？**
   - 若需要 **PostgreSQL、Valkey (Redis 相容)、MySQL 或 MariaDB** → **不要**自己跑無保護的通用容器，優先使用專案的 **Managed Database**（Blueprint `[[databases]]` 或平台資料庫功能，含儲存卷與備份排程）。
   - 若要部署 **WordPress、Miniflux、Nginx、Ollama** 等標準開源應用 → 先執行 `aigo templates list --json` 檢查是否有官方 **Catalog v3 範本**；若有，優先走 `aigo templates export` 標準流程。
2. **是否需要非 JS/TS/Wasm 執行環境、原生系統套件或自訂 Base Image？**
   - 例如 Go / Rust / Python FastAPI / PyTorch / FFmpeg / Playwright Chromium 本體 / 自訂系統 binary → 選 **Container Service**。
   - *例外*：舊版 AI-GO Custom App 搬遷且希望整批保留既有 Python Action 腳本時，可依 `aigo-custom-app-migration` 評估以 Pyodide 跑在 Worker 內；全新開發的 Python 服務一律選 Container Service。
3. **是否需要公網原始 L4 TCP/UDP 連接埠，或掛載持久化檔案系統卷 (PVC)？**
   - 例如自訂 TCP 協定伺服器、遊戲伺服器、MQTT、需要寫入本地磁碟目錄的傳統應用 → 選 **Container Service**。
4. **是否受益於免維運有狀態 Bindings、靜態 SPA 同源託管或秒級 Bundle 部署？**
   - 需要 React/Vite SPA + API 全端同源部署、Durable Objects（房間協作、單一持有者強一致狀態、休眠 WebSocket）、D1 / KV / R2 / Queues / Workflows / Cron / Rate Limit / Workers AI → **優先選 Worker**。
5. **系統同時包含「前端／API 閘道／即時狀態協調」與「重度多語言運算後端」？**
   - 選 **同一 Project 內的混合架構（Worker + Container Service + Managed Database）**（見第 4 節）。

---

## 3. 常見場景選型速查表

| 應用場景 | 推薦選型 | 理由 |
| --- | --- | --- |
| React / Vue / Vite SPA + BFF API | **Worker** | `[assets]` 直接提供 SPA fallback 與 ETag，同源 `/api/*` 免設 CORS、秒級部署 |
| 多人即時協作、聊天室、WebSocket 狀態同步 | **Worker** | Durable Objects 提供單一持有者租約、SQLite 儲存與跨副本休眠 WebSocket |
| Webhook 接收器、佇列削峰、定時 Cron 同步腳本 | **Worker** | 原生 `[queues]`（含重試與 DLQ）與 `[triggers] crons`，免自己維運佇列叢集 |
| 輕量 AI Agent / Tool Calling / RAG 前門 | **Worker** | 原生 `[ai]` 對接平台 AI Gateway，長流程可搭配 `[[workflows]]` 持久化步驟 |
| 舊版 AI-GO `CustomApp` (Builder App) 搬遷 | **Worker** | 前端 SPA + 資料表 API + 排程與 R2 檔案完全契合 Worker 模型 |
| 舊版 AI-GO `HostedApp`（自訂 App）搬遷 | **Container Service**（純薄層 Node API 可評估轉 Worker） | 原生即為 zbpack / Dockerfile 容器映像，直接以 `--image` 或 `aigo up` 部署最穩妥 |
| Next.js / Nuxt 等依賴完整 Node 伺服器或原生套件的 SSR 專案 | **Container Service**（輕量 Vite SSR / Hono 則選 Worker） | 可用 Railpack 或 Dockerfile 安裝圖片最佳化等原生相依套件 |
| Python FastAPI / Django / 資料分析 / PDF 與影音處理 | **Container Service** | 需原生 Python 生態系、C 擴充與系統函式庫，並可設定自訂 CPU/RAM `resources` |
| Rust / Go 高吞吐微服務、自訂 TCP/UDP 服務 | **Container Service** | 原生編譯 binary 映像極小，支援自訂健康檢查 `probes` 與 `aigo ports open` L4 埠 |
| 既有 `docker-compose.yaml` 多容器專案匯入 | **Container Service (+ Managed DB)** | 直接用 `aigo deploy --project <p> --compose docker-compose.yaml` 自動轉譯服務與受管資料庫 |

---

## 4. 混合架構最佳實踐（Worker + Service 同專案協作）

在 `aigo-rs` 中，同一個 **Project** 映射到同一個隔離的 Kubernetes Namespace。**Worker、Container Service 與 Managed Database 可以並存在同一個 Project 內協同運作**：

1. **Worker 擔任前門與狀態協調層**：負責公開網域與 IAP 門禁 (`--access-gated`)、託管前端 SPA (`[assets]`)、Rate Limiting、Durable Objects 即時連線、R2 檔案上傳，以及 `[queues]` 非同步任務派送。
2. **Container Service 擔任內部運算引擎**：不設定公開 `route_host`（僅限專案 Namespace 內網存取），專門執行 Python ML、FFmpeg 轉檔、Playwright 渲染或 Rust/Go 核心服務。同專案的 Worker 可直接透過內部 DNS `fetch("http://<service-id>:<port>/internal/run", ...)` 呼叫該 Service。
3. **共用受管 PostgreSQL**：在專案建立受管 Postgres（如 `main-db`），Container Service 透過 `secret_refs`（如 `DATABASE_URL`）連線，Worker 則在 `wrangler.toml` 宣告 `[[databases]]` (`database = "main-db"`) 直接透過 `env.DB.query()` 讀寫同一座資料庫。

### 混合架構 `aigo.toml` Blueprint 最小骨架

單純選型或撰寫 Blueprint 不需要登入。若要匯出現況，先換成已確認的控制面網址和專案，在同一個 shell 核對 `tenant_id`、`principal_id` 和 `roles`。換 shell 時重新匯出網址並核對身分。PowerShell 請將下方的 `export` 改為 `$env:AIGO_API_URL = 'https://team.example.com'`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo auth whoami
```

身分符合才執行 `aigo deploy --project media-studio --export-blueprint`。部署會直接套用變更，先說明影響並取得同意。以下骨架同時編排三者，`[[workers]]` 不可包含 `image`。

```toml
version = 1
project = "media-studio"

[[databases]]
id = "main-db"
engine = "postgres"
version = "17"

[[services]]
id = "transcoder"
image = "ghcr.io/acme/transcoder:1.0.0"
port = 8080
depends_on = ["main-db"]

[[workers]]
id = "studio-web"
route_host = "studio.example.com"
access_gated = true
wrangler_toml = "name = \"studio-web\"\nmain = \"src/index.ts\"\n"
```

[混合專案範例](./examples/hybrid-project-blueprint/aigo.toml) 示範 PostgreSQL、Valkey `8.0`、轉檔服務和前門 Worker。轉檔服務掛載 ReadWriteOnce 磁碟，維持單一副本。設定 PostgreSQL 備份目的地後才能加排程。部署前換成實際映像、網域與 Secret 名稱，並備妥 Worker 原始碼和靜態資產。

---

## 5. 雙向轉換路徑（選錯或需求演進時如何調整）

- **從 Worker 轉為獨立容器 / Container Service**：
  - 執行 `aigo deploy --dry-run --outdir ./docker-out` 可在不連線平台的情況下，將 Worker 連同 `aigo-rs` Node 22 Runner 匯出為標準 `Dockerfile` 建置目錄。注意匯出映像不含平台的 `aigo-worker-host`（KV / D1 / DO / Queue 服務），若有使用這些有狀態 Bindings，轉為一般 Container Service 前需改接 PostgreSQL / Valkey / S3。
- **從薄層 Node.js Container Service 收斂為 Worker**：
  - 若某個 Container Service 只是跑無原生 C++ addon 的 Node.js HTTP API（如 Hono、itty-router 或標準 Fetch handler）或純靜態前端，移除 `Dockerfile`，補上 `wrangler.toml`，以 `aigo doctor -c wrangler.toml --json` 確認相依套件可靜態打包，即可改走免建置映像的 Worker 快路徑。

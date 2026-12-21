# 比較 Worker、Container Service 和資料服務

## 適用條件

先拆分各元件，再為每個元件選型。多個元件可在[同一專案組合](./hybrid-blueprint.md)。Worker 和 Container Service 都由 Deployment 執行，通常從一個副本開始。Worker 至少保留一個副本。服務的閒置與喚醒行為依環境而定。

| 租戶 | Service 原始碼建置 | 公網 L4 連接埠 | Worker 資源與節點 |
| --- | --- | --- | --- |
| Free（`cloud_saas`） | 不支援目錄上傳建置（含 `aigo up`）或 Git 建置，先確認現成映像資格 | 不提供 | CPU 與記憶體的請求量須分別等於上限。無節點偏好。 |
| Dedicated（`managed_dedicated`） | 支援 | 僅 TCP，受平台保留埠限制 | 可調資源和節點偏好。 |
| 自架（`self_hosted`） | 支援，上傳目錄需持久化物件儲存 | 依叢集能力使用 TCP 或 UDP | 可調資源和節點偏好。 |

## 選擇每個元件

| 應用場景 | 推薦選型 | 理由 |
| --- | --- | --- |
| React / Vue / Vite SPA + BFF API | **Worker** | `[assets]` 直接提供 SPA fallback 與 ETag，同源 `/api/*` 免設 CORS |
| 多人即時協作、聊天室、WebSocket 狀態同步 | **Worker** | Durable Objects 提供單一持有者租約、SQLite 儲存與跨副本休眠 WebSocket |
| Webhook 接收器、佇列削峰、定時 Cron 同步腳本 | **Worker** | 原生 `[queues]`（含重試與 DLQ）與 `[triggers] crons`，免自己維運佇列叢集 |
| 輕量 AI Agent / Tool Calling / RAG 前門 | **Worker** | 宣告 `[ai]` 並在部署後設定平台 AI Gateway 的模型別名與授權，長流程可搭配 `[[workflows]]` 持久化步驟 |
| 舊版 CustomApp（Builder App） | Worker | 先盤點 SPA、Python Actions、資料表與檔案。少量 Action 可重寫為 TypeScript，需保留 Python 腳本時先驗證 Pyodide 相容性。 |
| 舊版 HostedApp | Container Service | 用 `--image` 指定可拉取的現成映像，或依方案沿用 Dockerfile。純 Node HTTP API 可另評估 Worker。 |
| Next.js / Nuxt 等依賴完整 Node 伺服器或原生套件的 SSR 專案 | **Container Service**（輕量 Vite SSR / Hono 則選 Worker） | 可用 Railpack 或 Dockerfile 安裝圖片最佳化等原生相依套件 |
| Python FastAPI / Django / 資料分析 / PDF 與影音處理 | **Container Service** | 需原生 Python 生態系、C 擴充與系統函式庫，並可設定自訂 CPU/RAM `resources` |
| Rust、Go、MQTT、自訂傳輸協定或持久卷 | Container Service | 自訂映像、探針、檔案掛載與公網埠需符合租戶限制。 |
| 多容器 Compose 應用 | Container Service 搭配受管資料庫 | 以 `aigo deploy --project <p> --compose docker-compose.yaml` 匯入前先檢查轉換結果與資料卷。 |

## 設定與影響

| 評估維度 | Worker (`wrangler.toml` / `wrangler.jsonc`) | Container Service (`--service` / `aigo up` / `--compose`) |
| --- | --- | --- |
| **執行環境** | 平台固定的受管 `aigo-node22` 映像（Node.js 22.16+ + WebAssembly）；**禁止自訂 `image`** | 符合叢集要求的 OCI 映像（Dockerfile、Railpack 自動建置或現成 Registry Image） |
| **支援語言與原生依賴** | JavaScript / TypeScript / ESM / CJS / WebAssembly（無法 `apt install` 系統執行檔或編譯原生 C++ addon） | **任意語言與系統環境**（Rust、Go、Python C-ext / PyTorch、Java、FFmpeg、LibreOffice、Chromium 等） |
| **部署管道與速度** | **S3 Bundle 快路徑**：直接打包原始碼與靜態資產上傳物件儲存，免跑容器映像建置 | **OCI 映像管道**：拉取既有 Image，或經叢集內 BuildKit / Railpack 建置完成後再 Rollout |
| **產物大小** | 不設單檔或整包的固定上限，須預留儲存配額與 Pod 解包空間 | 依 OCI Registry 與節點磁碟容量而定（適合大型框架與系統依賴） |
| 網路 | HTTP、SSE、WebSocket 與 IAP | 同樣支援 HTTP、SSE、WebSocket 與 IAP。另可依方案開公網埠，`aigo ports open` 需 AAL3。 |
| **檔案系統與持久化磁碟** | `/bundle` 唯讀、`/tmp` 事件級暫存（無持久化磁碟卷） | **支援掛載持久化儲存卷 (`volumes` / PVC)**，可指定 `mount_path` 與 `size_gb` |
| **內建有狀態與平台能力** | KV、D1 (SQLite)、Managed Postgres (`[[databases]]`)、R2、Durable Objects（單一持有者租約 + 休眠 WS + Alarm）、Queues、Workflows、Rate Limit、跨副本 Cache、Assets SPA、需授權的 Workers AI | 無注入式 JS Bindings；透過環境變數／`secret_refs` 連線同專案受管資料庫（Postgres / Valkey / MySQL / MariaDB）或外部服務 |
| 排程 | Cron Triggers、Queues、Durable Object Alarm、Workflows | 容器內背景程序、外部佇列或獨立 CronJob |
| 執行設定 | 副本、路由、Secret 參照、CPU、記憶體與探針，依租戶選擇節點偏好 | 另可設定 `command`、`args`、磁碟與 `depends_on` |
| 建置與發布 | 本機或外部 CI 打包上傳 | 既有映像或平台建置。可設定 Git Deploy Key、Webhook 或 60 秒分支輪詢，以 `aigo git deploy-build` 部署歷史建置。 |
| 本機驗證 | `aigo dev` 模擬綁定，狀態在 `.aigo/`。外部服務另需設定。 | 使用語言工具、Docker 或 Compose 檢查映像與埠。 |

調整 Worker 資源與探針時先預覽 Pod 變更。Dedicated 和自架的受管 Worker、Service 可在「設定 → 節點偏好」填入 `kubernetes.io/hostname`。設定或清除都會觸發滾動部署。偏好不保證固定在該節點，也不決定建置位置。

## 執行步驟

1. 列出資料儲存與現成應用。PostgreSQL、Valkey、MySQL、MariaDB 先確認可用的受管引擎、持久卷和備份。WordPress、Miniflux、Nginx、Ollama 等可用 `aigo templates list --json` 查 Catalog，再評估範本與 `aigo templates export` 的適用性。
2. 對每個運算元件核對原生相依、檔案與網路需求。需要 pandas、FFmpeg、Chromium、系統套件、自訂映像或持久卷時選 Service。需要純 JS、TS、Wasm、SPA 或原生有狀態綁定時評估 Worker。
3. 核對同一應用其他元件，列出公開入口、內部呼叫、資料服務與授權範圍。要由平台建置時確認方案、來源與建置鍵名限制。需要限定建置鍵名時使用可明確指定鍵名的流程，避免 `aigo up` 重設限制。

## 成功判定

每個元件都有對應的執行環境、連線方式、持久化需求和可驗證的行為。規劃階段標出仍待確認的資格、成本和資料遷移，不需試部署。

## 失敗處理

- Worker 出現原生相依時，先確認能否換成可打包模組。若需改用容器，`aigo deploy --dry-run --outdir ./docker-out` 可匯出獨立 Docker 建置目錄。先審查建置腳本。輸出不含平台 binding host，KV、D1、DO、Queue 等須另行遷移或改接合適服務。
- 將輕量 Node.js Service 改成 Worker 時，先確認沒有依賴原生套件與持久卷，新增 `wrangler.toml`，以 `aigo doctor -c wrangler.toml --json` 檢查打包，通過行為驗證後再切換。

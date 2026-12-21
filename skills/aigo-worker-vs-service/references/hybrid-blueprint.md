# 混合架構與 Blueprint

## 適用條件

同一應用含前端、運算與資料服務時，先按[元件需求](./workload-selection.md)確認租戶資格、映像、儲存和網路限制。範例要新建受管 PostgreSQL，需使用已提供該引擎的自架或 Dedicated 環境。Free 不支援這項建立操作。只規劃時毋須讀取或變更真實環境。

## 選擇組合

| React、pandas、PostgreSQL 範例 | 選擇 | 驗收 |
| --- | --- | --- |
| React SPA 和對外 API | Worker | 前端深層路由可重新整理，API 能確認使用者。 |
| pandas 運算 | 內網 Container Service | 映像包含 Python 相依，Worker 可呼叫該服務。 |
| 共用交易資料 | 受管 PostgreSQL | 按工作負載核對資料庫權限與資料讀寫。 |

## 設定與影響

同一個專案對應一個 Kubernetes 命名空間。以下列出元件間的連線與授權方式。

1. Worker 負責公開網域與 IAP 門禁 (`--access-gated`)、託管前端 SPA (`[assets]`)、Rate Limiting、Durable Objects 即時連線、R2 檔案上傳，以及 `[queues]` 非同步任務派送。
2. 內部 Container Service 不設定公開 `route_host`，另確認內網連線政策，專門執行 Python ML、FFmpeg 轉檔、Playwright 渲染或 Rust/Go 核心服務。同專案的 Worker 可直接透過內部 DNS `fetch("http://<service-id>:<port>/internal/run", ...)` 呼叫該 Service。
3. 在專案建立受管 PostgreSQL（如 `main-db`），Container Service 透過 `secret_refs`（如 `DATABASE_URL`）連線，Worker 則在 `wrangler.toml` 宣告 `[[databases]]` (`database = "main-db"`) 直接透過 `env.DB.query()` 讀寫同一座資料庫。

`depends_on` 只描述相依關係。連線變數和 Secret 參照須另行確認，不能依賴建立順序自動提供。Worker 設定中不可指定 `image`。

## 執行步驟

1. 新專案先列出架構。現有專案需要匯出前先[核對目標](../SKILL.md#需要讀取既有專案時)，再用 `aigo deploy --project media-studio --export-blueprint` 讀取現況。
2. 以下是同一架構的轉檔案例。它描述服務、資料庫與 Worker 設定，未內嵌 Worker 程式碼。新建時另備部署包與靜態資產。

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

3. [混合專案範例](../examples/hybrid-project-blueprint/aigo.toml) 示範 PostgreSQL、Valkey `8.0`、轉檔服務和前門 Worker。轉檔服務掛載 ReadWriteOnce 磁碟，維持單一副本。設定 PostgreSQL 備份目的地後才能加排程。部署前換成實際映像、網域與 Secret 名稱，並備妥 Worker 原始碼和靜態資產。
4. 核對工作負載、映像、路由、資料庫、Secret 參照和儲存差異。預覽時停止，取得明確同意才套用。

## 成功判定

逐一檢查資料庫、Service 和 Worker 的實際狀態。確認前端可載入、內部呼叫有回應、資料連線正常，且只有預期的入口對外開放。

## 失敗處理

若服務無法啟動，先查映像、探針和磁碟掛載。Worker 讀不到後端時，檢查服務名稱、埠和網路政策。資料庫連線失敗時先核對同專案的綁定與憑證來源，不要為了排錯開啟公開埠或重建資料庫。

# 開發、測試與部署 Worker

## 適用條件

準備 Node.js 22.16 以上、v2 CLI、Worker 原始碼和設定檔。從現有專案開始時，先檢查建置腳本是否可信，依[功能與限制](./capabilities.md)核對相容性。使用自訂映像或原生系統套件時，先評估 Container Service。

## 選擇操作

| 目的 | 動作 | 停止點 |
| --- | --- | --- |
| 檢查設定、型別和打包內容 | `aigo types --check`、`aigo doctor -c wrangler.toml --json` | 查明失敗項目，毋須登入。 |
| 在本機測試資料與排程 | 使用獨立工作目錄和測試資料執行 `aigo dev` | 確認外部 API、AI、郵件等實際副作用已隔離或獲授權。 |
| 匯出 Docker 建置目錄 | `aigo deploy --dry-run --outdir ./out` | 使用新的空目錄，輸出不含平台的 binding host。 |
| 部署到平台 | 先[確認網址和身分](../SKILL.md#連線到平台前) | 列出打包、路由、登入方式與 Secret 參照的差異，取得同意才部署。 |

## 設定與影響

- Worker 使用受管執行環境，不指定 `image`。以下範例將 SPA 交給靜態資產處理，`/api/*` 由 Worker 優先處理。
- 本機密鑰放在未納入版本控制的 `.dev.vars`。勿放入 `[vars]`。正式環境在專案中管理 Secret。省略 `--secret` 可保留原參照，指定時需逐一傳入完整清單。僅在確定要解除全部參照時單用 `--clear-secret-refs`。
- 本機 D1 與部署環境的資料分開。下列 `--local` 指令只處理本機資料。遠端變更另核對目標、資料保留與授權。

## 執行步驟

### 建立或檢查 wrangler.toml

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

確認已備妥 `src/index.ts` 和 `public/`，再產生 TypeScript `Env` 型別。

```sh
aigo types
aigo types --check
```

### 檢查 D1 和部署包

有 D1 遷移檔案時，先檢查預定變更，再在本機套用。無 D1 時略過前兩行。

```sh
aigo d1 migrations apply DB --local --dry-run
aigo d1 migrations apply DB --local
aigo doctor -c wrangler.toml --json
```

### 選擇一種方式啟動本機伺服器

```sh
# 一般開發（預設監聽 127.0.0.1:8787，狀態存於 .aigo/）
aigo dev

# 開放 /__scheduled 測試 Cron，或使用機器可讀 JSON 事件流與動態埠號
aigo dev --test-scheduled
aigo dev --json --listen 127.0.0.1:0
```

### 部署到專案

以下是新建公開路由、只參照 `STRIPE_KEY` 的範例。換成實際專案、路由和完整鍵名清單，需要租戶登入時加入 `--access-gated`。先核對[控制面與身分](../SKILL.md#連線到平台前)，取得明確同意後再執行。

```sh
aigo deploy --project shop -c wrangler.toml --route-host shop.example.com --secret STRIPE_KEY
```

部署使用 `[ai]` 的 Worker 後，另行[設定 Gateway 並授權](./workers-ai.md)。

## 成功判定

先確認型別檢查通過且 `bundle.status` 為 `ok`，用 `bundle.files`、`bundle.bytes` 評估部署包。實測首頁、深層路由、API 和所需的排程與資料寫入。部署後核對新版本、副本就緒、實際回應與存取限制。

## 失敗處理

- 找不到設定檔或資產時，核對 `-c`、建置輸出、[模組規則與環境變數](./runtime-and-wrangler.md)。依[綁定錯誤資料](./bindings-reference.md#通用-binding-錯誤處理)定位問題。
- 部署結果不明時先查現況、事件和日誌，不重送。如需移除 Worker，以實際部署名稱取代 `edge`，先執行 `aigo delete worker edge --project shop` 預覽。說明會刪除的資源、受影響的路由及風險，取得明確同意後才在原指令加上 `--apply`。

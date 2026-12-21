# Worker 本機開發與資料遷移

只做離線檢查時，先用 `aigo doctor -c wrangler.toml --json`。啟動開發伺服器前先檢查專案程式和建置命令。寫入資料前先確認來源、目的地及備份。

## 本機開發

在可信任且包含 `wrangler.toml` / `wrangler.jsonc` 的目錄執行（離線命令預設使用 `.aigo/` 狀態目錄，與 `aigo dev` 共用本地狀態）：

```sh
# 1. 產生或檢查 TypeScript Env 型別宣告（預設輸出 worker-configuration.d.ts）
aigo types
aigo types --check

# 2. 離線診斷 Worker 入口、npm 匯入與模組規則，查看打包檔案數及位元組數
aigo doctor -c wrangler.toml --json

# 3. 本機啟動 Worker 與模擬 Bindings（預設 127.0.0.1:8787）
aigo dev
aigo dev --test-scheduled                    # 開放 /__scheduled 測試排程
aigo dev -c app/wrangler.toml -c auth/wrangler.jsonc  # 同組執行多個互信 Worker
aigo dev --json --listen 127.0.0.1:0         # 隨機空埠 + JSON Lines 事件輸出（供自動化腳本讀取 ready.url）
```

## D1 查詢、Migration 與資料搬移 (`d1`, `migrate`)

```sh
# 本機 D1（預設 --local）
aigo d1 migrations list DB
aigo d1 migrations apply DB --dry-run
aigo d1 migrations apply DB
aigo d1 execute DB --command "SELECT count(*) AS total FROM users" --json
aigo d1 execute DB --file ./seed.sql

# 匯入 SQL 匯出檔或 Cloudflare D1 / Durable Objects
aigo migrate prepare --dry-run
aigo migrate d1 DB --file ./export.sql --dry-run
aigo migrate d1 DB --file ./export.sql
aigo migrate backfill ROOM --file ./rooms.jsonl --dry-run
```

> **遠端 `--remote` 授權注意**：`aigo d1 ... --remote` 與 `aigo migrate ... --remote` 直連 `aigo-worker-host`，**不使用 `aigo login` 的使用者登入憑證**。執行前必須設定 `AIGO_BINDING_HOST_URL`（HTTPS 或本機 tunnel）與對應 Worker Binding 的 `AIGO_CAPABILITY_TOKEN_FILE`（或 `AIGO_CAPABILITY_TOKEN`），並先停止共用同一本地狀態目錄的其他程序。

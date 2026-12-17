---
name: aigo-cli
description: >-
  操作 aigo-rs 統一命令列工具（aigo CLI）的完整流程與安全守則：涵蓋身分驗證與 AAL3 Passkey 升階、
  叢集與 Worker 診斷（doctor）、Worker 本機開發與型別／D1／資料遷移（dev、types、d1、migrate）、
  部署 Worker / Container Service / Compose / Blueprint（deploy、up、git、ports）、日誌與內部通道
  （logs、connect）、Catalog 範本與元件匯出（templates、components）及自架安裝（install、boot）。
  當使用者要求使用 aigo CLI 執行開發、部署、查詢、排錯或叢集操作時啟用此技能。
metadata:
  version: "0.4.0"
---

# 操作 `aigo-rs` CLI (`aigo`) 指南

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
>    | 開發、設定或除錯 Worker 與 Bindings | `aigo-worker-guide` |
>    | 決定用 Worker、Container Service、Catalog 範本或 Blueprint | `aigo-worker-vs-service` |
>    | 把舊版 AI-GO Custom App 遷移到 Worker | `aigo-custom-app-migration` |
>    | 把疑似平台缺陷或文件缺口回報給 AI GO 開發團隊 | `aigo-issue-report` |
> 3. **疑似平台問題**：不要自行開 GitHub issue，改用 `aigo-issue-report`。
<!-- aigo-skills:shared:end -->

`aigo` 是 `aigo-rs` 的單一二進位命令列工具，同時涵蓋本機 Worker 開發模擬、遠端控制面工作負載部署、內部資源安全通道，以及地端 Kubernetes 叢集安裝與目錄匯出。完整子命令與旗標字典見 [`references/command-reference.md`](./references/command-reference.md)。

---

## 1. 操作前安全守則（必讀）

1. **先確認目標控制面與叢集 Context**：
   - `--api-url`（或環境變數 `AIGO_API_URL`）未設定時預設連線 `http://127.0.0.1:8080`。對遠端環境操作前，務必確認目標控制面網址、`--project` 名稱，以及檢視 K8s 時使用的 `--context`。
2. **遠端寫入命令會立即套用（無互動式 `[y/N]` 暫停）**：
   - `aigo deploy`（不含 `--dry-run` 與 `--export-blueprint`）、`aigo up`、`aigo git rebuild` / `deploy-build` / `auto-deploy`、`aigo ports open` / `close`、`aigo billing set-cap`、`aigo marketplace install-addon` / `publish` 執行時會向控制面送出 `plan` 並**自動接著提交 `plan_token` 完成 `apply`**。
   - **執行任何遠端寫入命令前，必須先向使用者說明變更對象與影響並取得明確同意**。若需在不套用的前提下預覽遠端控制面 diff、warnings 與風險，請先呼叫 `POST /api/v1/projects/{project}/plan` 或先以 `aigo deploy --project <p> --export-blueprint` 讀取現況。
3. **區分兩個常被誤解的旗標**：
   - `aigo deploy --dry-run [--outdir ./out]`：**僅限本機 Worker 匯出獨立 Docker 建置目錄**（完全不連線控制面、免填 `--project`，且不可搭配 `--service`、`--compose`、`--blueprint`），不是遠端部署預覽。
   - `aigo doctor`：**不加 `-c`** 時檢查遠端控制面與 Kubernetes 叢集健康狀態；**加上 `-c wrangler.toml`** 時改為離線檢查本機 Worker 設定與靜態打包。
4. **密鑰不落地、不外洩**：
   - 切勿在命令列直接傳遞明文密碼（請用互動輸入或環境變數如 `AIGO_PASSWORD`），亦不可將 `.dev.vars`、Secret 明文或 Token 印到輸出中。
   - `aigo deploy --secret <NAME>` **只接受平台已存在的 Project Secret 鍵名**（`secret_refs`），不接受 `KEY=VALUE`。
5. **AAL3 高權限驗證**：
   - `aigo connect`、`aigo ports open`、`aigo ports close`、`aigo billing set-cap` 及揭露機密要求 **AAL3 Passkey 驗證**。先執行 `aigo auth step-up`（或在支援的命令加 `--step-up`），交由使用者本人在瀏覽器完成硬體金鑰／Passkey 驗證。

---

## 2. 認證、環境檢查與本機主控台

指令失敗時先查 [`references/errors-and-next-steps.md`](./references/errors-and-next-steps.md)，不要直接重試。

先以唯讀命令確認 CLI 版本、登入身分與環境健康狀態。電腦上還沒有 CLI、還沒登入，或不確定部署是哪一種模式時，先走 `aigo-getting-started`。

> **線上託管的租戶沒有 kubeconfig**：`aigo doctor` 不要帶 `--context`（帶了會在 Kubeconfig 這一項失敗）。
> 叢集相關的檢查會顯示略過，這是正常的。

```sh
aigo --version
aigo --api-url https://console.example.com auth whoami
aigo --api-url https://console.example.com doctor --output json                  # 線上託管
aigo --api-url https://console.example.com doctor --context prod --output json   # 自管的叢集
```

- **一般登入**（憑證以 `0600` 權限儲存於本機）：
  ```sh
  aigo --api-url https://console.example.com login --email dev@example.com --save
  ```
- **AAL3 Passkey 升階驗證**：
  ```sh
  aigo --api-url https://console.example.com auth step-up
  ```
- **啟動內嵌本機 Web Console**：
  ```sh
  # 連接指定 kubeconfig context
  aigo ui --context prod

  # 啟動純離線展示沙箱（不接觸真實叢集）
  aigo ui --offline --seed-demo
  ```

---

## 3. Worker 本地開發、型別、D1 與資料遷移

在包含 `wrangler.toml` / `wrangler.jsonc` 的目錄執行（離線命令預設使用 `.aigo/` 狀態目錄，與 `aigo dev` 共用本地狀態）：

```sh
# 1. 產生或檢查 TypeScript Env 型別宣告（預設輸出 worker-configuration.d.ts）
aigo types
aigo types --check

# 2. 離線診斷 Worker 入口、npm 匯入、模組規則與 10 MiB / 50 MiB 打包限制
aigo doctor -c wrangler.toml --json

# 3. 本機啟動 Worker 與模擬 Bindings（預設 127.0.0.1:8787）
aigo dev
aigo dev --test-scheduled                    # 開放 /__scheduled 測試排程
aigo dev -c app/wrangler.toml -c auth/wrangler.jsonc  # 同組執行多個互信 Worker
aigo dev --json --listen 127.0.0.1:0         # 隨機空埠 + JSON Lines 事件輸出（供自動化腳本讀取 ready.url）
```

### D1 查詢、Migration 與資料搬移 (`d1`, `migrate`)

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

---

## 4. 部署工作負載（Worker、Service、Compose、Blueprint）

執行以下部署命令前，請先確認已取得使用者同意：

### 4.1 部署 Worker

```sh
# 單一 Worker 部署（自動執行 [build] -> 打包上傳 S3 Bundle -> plan -> apply）
aigo deploy --project shop -c wrangler.toml --route-host shop.example.com --access-gated --secret API_KEY

# 多 Worker 同部署群組（第一個 -c 決定部署名與預設路由；不可搭配 --env 或 --no-bundle）
aigo deploy --project edge -c gateway/wrangler.toml -c auth/wrangler.jsonc

# 僅匯出本機獨立 Docker 建置目錄（不接觸控制面）
aigo deploy --dry-run --outdir ./docker-out -c wrangler.toml
```

部署 Worker 時實測到的行為（2026-12-17，正式環境的線上託管租戶）：

- 沒有給 `--route-host` 就**沒有對外網址**：只會建立工作負載本身，要對外提供服務得指定網域。
- 內容沒有變動時再部署一次，`changes` 是空的，平台不做任何事。
- 改了程式後再部署，CLI 會印 `Warning: restart needed for workloads`，但新版約 5 秒後就自動上線，**不需要另外重啟**。
- **CLI 沒有刪除工作負載的指令，也沒有列出專案名稱的指令**。要刪除請使用者到主控台操作；專案名稱請使用者從主控台確認。
- 本機打包與 `aigo dev` 需要 Node.js 22.16 以上。

### 4.2 部署 Container Service

```sh
# 方式 A：打包本機目錄上傳並由叢集建置部署
aigo up . --project shop --service web --port 8080 --route-host www.example.com

# 方式 B：部署現成容器映像
aigo deploy --project shop --service api --image ghcr.io/org/api:1.2.0 --port 8080 --replicas 2 --route-host api.example.com --secret DATABASE_URL

# 方式 C：綁定 Git 儲存庫由叢集內 BuildKit / Railpack 建置
aigo deploy --project shop --service api --git-url git@github.com:org/api.git --git-revision main --build-backend railpack --port 8080
```

### 4.3 匯入 Docker Compose 與管理 Blueprint (`aigo.toml`)

```sh
# 匯入 Docker Compose（預設將資料庫映像轉為受管資料庫，可用 --no-managed-db 保留原容器）
aigo deploy --project shop --compose docker-compose.yaml --env-file .env

# 匯出專案目前狀態為 aigo.toml Blueprint（唯讀安全）
aigo deploy --project shop --export-blueprint > aigo.toml

# 套用 aigo.toml Blueprint
aigo deploy --project shop --blueprint aigo.toml
```

### 4.4 Git 自動建置與公網 L4 連接埠

```sh
# 查詢服務建置紀錄、手動觸發重建、回滾至指定歷史 Build
aigo git builds --project shop --service api
aigo git rebuild --project shop --service api --revision main
aigo git deploy-build --project shop --service api --build <build-id>
aigo git auto-deploy --project shop --service api --enabled true

# 管理公網 L4 TCP/UDP 連接埠（open / close 需 AAL3 與使用者明確同意）
aigo ports list --project shop
aigo ports open --project shop --service game-srv --port 25565 --protocol tcp --step-up
aigo ports close --project shop --service game-srv --port 25565 --protocol tcp --step-up
```

---

## 5. 線上日誌、內部安全通道、帳務與市集

```sh
# 讀取或串流服務／Worker／資料庫／特定 Pod 日誌（唯讀安全）
aigo logs --project shop --service shop-api --tail 100 --timestamps
aigo logs --project shop --service shop-api --previous
aigo logs --project shop --service shop-api -f
aigo logs --project shop --pod shop-api-7d4b9c-x2k9p --container runner

# 建立通過 AAL3 驗證的本機安全通道以連線內部資料庫或未公開服務
aigo connect --project shop --target main-db --port 5432 --listen 127.0.0.1:15432 --step-up

# 檢視用量帳單與設定月度硬性花費上限（set-cap 需 AAL3）
aigo billing status
aigo billing set-cap --usd 200

# 瀏覽雙軌市集與佈建受管 Add-on
aigo marketplace list
aigo marketplace install-addon --project shop --addon postgres-pro --plan starter
```

---

## 6. Catalog 範本、叢集基礎設施元件與自架安裝

### 6.1 匯出與套用 Catalog v3 應用範本 / 基礎設施元件

所有透過 `kubectl` 的叢集寫入都必須遵循 **單次匯出成檔 → Server-Side Diff 交由使用者審閱同意 → 以對應 `--field-manager` Server-Side Apply 同一份檔案**：

1. **先查詢清單與必填欄位**（勿猜測參數或版本）：
   ```sh
   aigo templates list --json
   aigo components list --json
   ```
2. **單次匯出成檔並保留**（`templates export` 每次執行都會產生新的隨機密碼，切勿重複匯出覆蓋）：
   ```sh
   aigo templates export wordpress --project shop --domain blog.example.com --cluster-issuer letsencrypt --set adminEmail=ops@example.com > wordpress.yaml
   aigo components export cert-manager --format helmchart > cert-manager.yaml
   ```
   - 保留元件匯出檔中的 `Namespace`（含 `aigo.dev/platform: "true"` 與 Pod Security 標籤），切勿手寫 `kubectl create namespace`。
   - 若元件匯出同時含有 Chart 與該 Chart 安裝後才存在的自訂資源（如 `ClusterIssuer`），先拆出基礎物件套用並以 `kubectl wait --for condition=established crd/<name> --context <ctx>` 等待 CRD 就緒，再套用剩餘自訂資源。
3. **執行 Server-Side Diff 並等待使用者同意**（Catalog 範本固定用 `--field-manager aigo-catalog`，基礎設施元件固定用 `--field-manager aigo`）：
   ```sh
   kubectl diff --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   kubectl diff --server-side --field-manager aigo --context prod -f cert-manager.yaml
   ```
4. **使用者同意後套用同一份檔案並重新診斷**（若遇欄位擁有權衝突，停下詢問，**絕不自行加上 `--force-conflicts`**）：
   ```sh
   kubectl apply --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   aigo doctor --context prod --output json
   ```

### 6.2 地端自架安裝 (`install`, `bootstrap`)

```sh
# 1. 先用 --dry-run 預覽安裝清單
aigo install --distribution k3s --domain example.com --acme-email ops@example.com --dns-provider cloudflare --dry-run

# 2. 使用者確認後輸出安裝包至目錄（切勿未經明確同意傳入 --rotate-secrets）
aigo install --distribution k3s --domain example.com --acme-email ops@example.com --dns-provider cloudflare --output-dir ./aigo-install

# 3. 安裝完成且 doctor 通過後，初始化第一個租戶與管理員
aigo bootstrap --email admin@example.com --tenant-name acme --save
```

---

## 7. 進階參考與自動化腳本範本

- **若要撰寫非互動式 CI Worker 型別檢核、離線打包檢查、部署與日誌驗收腳本**：讀取 [`./examples/ci-worker-deploy.sh`](./examples/ci-worker-deploy.sh)。
- **若要執行 Catalog v3 範本單次匯出、`kubectl diff/apply --server-side --field-manager aigo-catalog` 與人工確認流程**：讀取 [`./examples/catalog-template-rollout.sh`](./examples/catalog-template-rollout.sh)。
- **指令失敗、不確定下一步時**：讀取 [`./references/errors-and-next-steps.md`](./references/errors-and-next-steps.md)。裡面只收實際重現過的訊息，以及查不到時的處理通則。
- **需要查詢全域環境變數、各個頂層子命令、完整旗標與互斥規則字典時**：讀取 [`./references/command-reference.md`](./references/command-reference.md)。

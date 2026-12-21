---
name: aigo-cli
description: >-
  查詢 AI-GO v2 的 aigo CLI 指令與旗標，或用 CLI 登入、在本機測試 Worker、
  查詢專案、下載已部署的 Worker、管理 D1、部署或移除工作負載及查閱日誌。適用於需要具體命令、確認寫入影響或排解 CLI 錯誤時。
---

# 操作 `aigo-rs` CLI (`aigo`) 指南

實際操作前，用 `aigo skills list --json` 確認清單只有 `aigo`。若不支援 `skills`，先檢查執行檔路徑，改用 v2 的完整路徑再繼續。兩代 CLI 同名，請勿只看版號就執行 `aigo update`。

查旗標時先看 [CLI 速查表](./references/command-reference.md) 和本機 `aigo help`。租戶操作流程可用 `aigo skills show aigo` 離線查閱。

---

## 1. 操作前安全守則（必讀）

1. **確認控制面與專案**
   - 控制面指令預設連線 `http://127.0.0.1:8080`，也可能沿用舊的環境設定。先照第 2 節匯出已確認的網址，核對登入身分和 `--project`。`--api-url` 只影響當次呼叫。只有檢查自管叢集才詢問 `--context`。
2. **遠端寫入命令會立即套用（無互動式 `[y/N]` 暫停）**：
   - `aigo deploy`（不含 `--dry-run` 與 `--export-blueprint`）、`aigo up`、`aigo git rebuild` / `deploy-build` / `auto-deploy`、`aigo ports open` / `close`、`aigo billing set-cap`、`aigo marketplace install-addon` / `publish` 執行時會向控制面送出 `plan` 並**自動接著提交 `plan_token` 完成 `apply`**。
   - **執行任何遠端寫入命令前，必須先向使用者說明變更對象與影響並取得明確同意**。若需在不套用的前提下預覽遠端控制面 diff、warnings 與風險，請先呼叫 `POST /api/v1/projects/{project}/plan` 或先以 `aigo deploy --project <p> --export-blueprint` 讀取現況。
3. **區分兩個常被誤解的旗標**：
   - `aigo deploy --dry-run [--outdir ./out]`：**僅限本機 Worker 匯出獨立 Docker 建置目錄**（完全不連線控制面、免填 `--project`，且不可搭配 `--service`、`--compose`、`--blueprint`），不是遠端部署預覽。
   - `aigo doctor` 加上 `-c wrangler.toml` 時離線檢查本機 Worker 設定與靜態打包。省略 `-c` 時會檢查控制面，也可能連到本機設定的 Kubernetes 叢集。
4. **密鑰不落地、不外洩**：
   - 密碼、驗證碼與重設連結由本人處理。不要代收或把明文密碼放在命令列，也不要輸出 `.dev.vars`、Secret 明文或 token。
   - `aigo deploy --secret <NAME>` **只接受平台已存在的 Project Secret 鍵名**（`secret_refs`），不接受 `KEY=VALUE`。
5. **AAL3 高權限驗證**：
   - `aigo pull`、`aigo connect`、`aigo ports open`、`aigo ports close`、`aigo billing set-cap` 及揭露機密要求 **AAL3 Passkey 驗證**。先執行 `aigo auth step-up`（或在支援的命令加 `--step-up`），交由使用者本人在瀏覽器完成硬體金鑰／Passkey 驗證。

---

## 2. 認證與環境檢查

換成已確認的控制面網址，每個 shell 和 CI job 都要設定。PowerShell 用 `$env:AIGO_API_URL = 'https://team.example.com'` 取代 `export`。核對 `tenant_id`、`principal_id` 和 `roles`，不符就停止。純本機操作可略過此步，尚未初始化的控制面見第 6.2 節。

```sh
export AIGO_API_URL='https://team.example.com'
aigo auth whoami
```

- **尚未登入**時，由本人在設定相同網址的終端機登入，再查一次身分。第一次使用可依 `aigo-getting-started` 的引導操作。若登入失敗，依[帳號復原指令](./references/command-reference.md#認證與初始化)處理。
  ```sh
  aigo login --passkey --email dev@example.com
  ```
  由本人在主控台輸入終端機顯示的驗證碼，核對租戶和信箱後以通行密鑰核准。Windows 請自行開啟顯示的網址，其他平台可加 `--no-browser`。若使用密碼，改執行 `aigo login --email dev@example.com`。代理不代收密碼、驗證碼、連結或權杖。
- **查詢專案**時，執行 `aigo projects list --json`，用 `id` 填入 `--project`。`display_name` 是選填的顯示名稱。若有多個可能的目標，列出選項請使用者確認。
- **線上託管**（`cloud_saas`、`managed_dedicated`）不需要 kubeconfig。若沒有預設叢集連線，可用 `aigo doctor --output json` 診斷控制面。叢集檢查略過是正常的。若電腦已有其他叢集設定，僅核對登入身分，避免連到無關叢集。
- **自管叢集**（`self_hosted`）需要檢查 Kubernetes 時才指定已確認的 context。
  ```sh
  aigo doctor --context prod --output json
  ```
- **AAL3 Passkey 升階驗證**：
  ```sh
  aigo auth step-up
  ```

---

## 3. Worker 下載、本地開發、型別、D1 與資料遷移

### 下載線上的 Worker

使用具備專案 `View`、`Deploy`、`ReadSecret` 權限的個人帳號完成 Passkey 升階驗證。等部署完成後再下載。

```sh
aigo pull --project shop --worker inventory --outdir ./inventory-copy
```

預設輸出到目前目錄下與 Worker 同名的新資料夾，目的地已存在時停止。下載包含已部署的檔案與目前的 `wrangler.toml`。設定可獨立更新。若部署包只有建置成品，需另向原專案取得未上傳的原始碼。

下載不會執行程式。平台只提供 Secret 鍵名，執行或分享前仍應檢查檔案是否含有直接寫入的敏感值。重新部署前請核對網域、存取限制和 `--secret` 綁定。

多個 Worker 合併部署時，下載包保留所有已部署檔案，但合併後的設定無法還原原始服務綁定。`deploy` 和 `--dry-run` 會在建置前停止。請回到原始專案，用 `-c` 依序指定主 Worker 和各個相依 Worker 的設定檔。

### 本機開發

在包含 `wrangler.toml` / `wrangler.jsonc` 的目錄執行（離線命令預設使用 `.aigo/` 狀態目錄，與 `aigo dev` 共用本地狀態）：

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

### 4.5 移除單一工作負載

核對專案 ID、種類和實際部署名稱，先預覽影響。

```sh
aigo delete worker edge --project shop
```

向使用者說明變更、受影響的路由、警告及風險。取得明確同意後，才在同一指令加上 `--apply` 重新規劃並套用。刪除資料庫可能造成資料遺失。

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

## 6. Catalog 範本、叢集基礎設施元件與控制面初始化

線上託管租戶可透過控制面查詢範本和元件。以下需要 `kubectl` 的步驟只適用於有叢集權限的自管環境。

### 6.1 匯出與套用 Catalog v3 應用範本 / 基礎設施元件

所有透過 `kubectl` 的叢集寫入都必須遵循 **單次匯出成檔 → Server-Side Diff 交由使用者審閱同意 → 以對應 `--field-manager` Server-Side Apply 同一份檔案**：

1. **先查詢清單與必填欄位**（勿猜測參數或版本）：
   ```sh
   aigo templates list --json
   aigo components list --json
   ```
2. **單次匯出成檔並保留**。在新的私人目錄操作，每次匯出都會產生新的隨機密碼。只保留成功且非空的檔案，匯出失敗就停止並清掉不完整的檔案。沿用舊檔前須確認目標和內容。
   ```sh
   umask 077
   aigo templates export wordpress --project shop --domain blog.example.com --cluster-issuer letsencrypt --set adminEmail=ops@example.com > wordpress.yaml
   aigo components export cert-manager --format helmchart > cert-manager.yaml
   ```
   - 保留元件匯出檔中的 `Namespace`（含 `aigo.dev/platform: "true"` 與 Pod Security 標籤），切勿手寫 `kubectl create namespace`。
   - 若元件匯出同時含有 Chart 與該 Chart 安裝後才存在的自訂資源（如 `ClusterIssuer`），先拆出基礎物件套用並以 `kubectl wait --for condition=established crd/<name> --context <ctx>` 等待 CRD 就緒，再套用剩餘自訂資源。
3. **逐檔執行 Server-Side Diff**。結束碼 0 表示沒有變更，1 才需遮蔽機密並交由使用者審閱。其他結束碼代表比對失敗，立即停止。目標或檔案有變動時重新比對並取得同意。
   ```sh
   kubectl diff --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   kubectl diff --server-side --field-manager aigo --context prod -f cert-manager.yaml
   ```
4. **使用者同意後套用同一份檔案並重新診斷**（若遇欄位擁有權衝突，停下詢問，**絕不自行加上 `--force-conflicts`**）：
   ```sh
   kubectl apply --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   aigo doctor --context prod --output json
   ```

### 6.2 透過控制面 API 建立首位管理員 (`bootstrap`)

先確認已安裝的自管控制面網址及對應的 Kubernetes context。PowerShell 沿用前面設定的 `$env:AIGO_API_URL`，略過 `export`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo doctor --context prod --output text
curl -qfsS "$AIGO_API_URL/api/v1/system/mode"
```

確認回應的 `mode` 為 `self_hosted` 且 `needs_bootstrap` 為 `true`，缺值或不符就停止。取得同意後，由本人在設定相同網址的終端機建立首位管理員，並核對租戶和身分。

```sh
aigo bootstrap --email admin@example.com --tenant-name acme --save
aigo auth whoami
```

---

## 7. 進階參考與自動化腳本範本

- [CI Worker 部署](./examples/ci-worker-deploy.sh) 會在身分、型別與打包檢查通過後直接部署並查日誌。只在已核准的部署 job 執行，為該 job 指定 `AIGO_API_URL`、`AIGO_PROJECT` 和對應的 `AIGO_TOKEN`。內部服務設定 `AIGO_ACCESS_GATED=true`。
- [CI Service 原始碼部署](./examples/ci-service-up-deploy.yml) 是 Container Service 的 CI 做法：在 GitHub Actions 安裝控制面提供的 CLI，用 `aigo up` 上傳 repo，平台在叢集內建置、推進平台自己的 registry（專屬租戶是該租戶的 ECR repo）並重新部署，不需要外部 registry、拉取憑證或選擇 CPU 架構。打包會略過 `.git`，並遵守 `.gitignore`、`.dockerignore`、`.aigoignore`。對既有服務 `aigo up` 是合併：機密變數、環境變數、資源、副本數和路由都保留；但建置設定整組以這次參數為準，每次都要帶同一個 `--dockerfile`（省略會改用 Railpack，有 Dockerfile 也不會讀），`--port` 要等於服務現有的埠（不同會回 409），CI 不要帶 `--route-host`（會一併改寫 `access_gated`）。第一次執行建立的服務沒有路由，只有叢集內位址；要對外時，建議在 console 服務頁的「網路」分頁建立路由（不會重新部署）；或從與 CI 最後部署相同 commit 的乾淨 checkout，用同樣參數加 `--route-host <host>` 跑一次 `aigo up`（要求登入才能存取再加 `--access-gated`），這會重新建置並部署本機目錄。之後 CI 部署會保留這條路由。每次執行都會重新建置。`aigo up` 不等建置完成，build ID 在輸出的 `build_runs`。範例用 `aigo git builds` 等到 `succeeded` 且 `auto_deployed` 為 true 才算成功；建置成功但沒有部署時（例如被較新的部署取代或超過支出上限）`auto_deployed` 為 false，原因在 `error_summary`。完整建置日誌在 console 服務頁的「建置」分頁。同一服務的部署用 `concurrency` 排隊，避免舊 commit 最後才套用。repo 變數設 `AIGO_API_URL`、`AIGO_PROJECT`、`AIGO_SERVICE`；`AIGO_TOKEN` 是 ServiceAccount 的權杖，ServiceAccount 的角色：內建的 `deployer` 權限涵蓋租戶內所有專案；建議改指定自訂角色，動作給 `view`、`propose_change`、`deploy`，`project_ids` 只列這個專案（即 `AIGO_PROJECT` 的 slug），`require_aal3` 不要開（ServiceAccount 達不到 AAL3，開了會被拒），並讓 ServiceAccount 只持有這個角色（角色會疊加，同時保留 `deployer` 就又涵蓋所有專案），權杖外流時影響才只限這個專案。權杖效期設短，存成 GitHub environment secret，並把該 environment 的部署分支限定為預設分支，其他分支的 workflow 才讀不到。
- [自管叢集 Catalog 部署](./examples/catalog-template-rollout.sh) 需要 `AIGO_API_URL` 和 `KUBE_CONTEXT`。先確認兩者指向同一環境。重新執行時，核對已匯出檔案的專案、網域及內容後才設 `REUSE_EXPORT=true`。改用新參數時另指定空的 `OUT_FILE` 路徑。

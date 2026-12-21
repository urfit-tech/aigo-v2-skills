# 部署 Container Service

[適用條件](#適用條件) · [選擇部署方式](#選擇部署方式) · [設定與影響](#設定與影響) · [執行步驟](#執行步驟) · [成功判定](#成功判定) · [失敗處理](#失敗處理)

## 適用條件

先[確認控制面與身分](../SKILL.md#確認控制面與身分)，核對租戶模式、專案 ID、服務名稱、目前映像、連接埠與建置設定。若無法確認模式，先向管理員查證，勿用上傳試探權限。

| 租戶模式 | 可否由平台建置 Service 映像 | 部署前確認 |
| --- | --- | --- |
| Free（`cloud_saas`） | 不提供 Service 原始碼建置，包括目錄上傳建置、Git 建置和重建 | 停止這條流程。先確認是否允許部署現成映像，或評估適用的 Worker。 |
| Dedicated（`managed_dedicated`） | 支援目錄上傳與 Git 建置 | 核對專案權限、建置額度與叢集狀態。 |
| 自架（`self_hosted`） | 支援原始碼建置 | `aigo up` 需要持久化物件儲存。只有暫存空間時，先請管理員設定持久化儲存。 |

## 選擇部署方式

| 來源與需求 | 使用方式 | 決策依據 |
| --- | --- | --- |
| 本機目錄或 CI 已簽出的程式碼 | `aigo up` | 每次上傳並重建。平台推送到自己的映像庫，Dedicated 使用該租戶的 ECR。無需另備外部映像庫、拉取憑證或指定 CPU 架構。 |
| 可拉取的既有 OCI 映像 | `aigo deploy --service … --image …` | 略過原始碼建置。核對映像來源、版本、架構、拉取權限及租戶限制。 |
| 要由平台讀取 Git | `aigo deploy --service … --git-url …` | 核對儲存庫權限、revision、建置後端及私有儲存庫的存取設定。 |
| 多個服務或資料庫 | `aigo deploy --compose` 或 `--blueprint` | 確認各服務的來源、資料庫轉換、持久卷和對外路由。包含原始碼建置的項目仍受模式限制。 |

## 設定與影響

### 既有服務執行 `aigo up` 的結果

| 欄位 | 行為 | 執行前要做的事 |
| --- | --- | --- |
| 執行時環境變數、Secret 參照、資源、副本數 | 保留 | 核對既有設定，不將 Secret 值寫入原始碼。 |
| 連接埠 | 必須相符，預設為 `8080` | 每次帶入既有埠。不一致會收到 HTTP 409。 |
| 路由與 `access_gated` | 省略 `--route-host` 時保留。指定主機會一併寫入該路由的存取限制 | 一般 CI 省略路由。若明確要設定需登入的路由，同時加 `--access-gated`。 |
| 建置來源、後端、Dockerfile、上下文 | 整組替換為本次目錄與參數，原 Git 來源與輪詢設定不會沿用 | 每次帶齊 `--context-dir` 和 `--dockerfile` 等必要參數。指定 Dockerfile 使用 BuildKit，省略時一律使用 Railpack，即使目錄已有 Dockerfile。 |
| 建置可讀鍵名 `build_secret_keys` | 重設為預設值，允許所有專案「建置」範圍的鍵 | `aigo up` 沒有鍵名選項。若原本只允許部分鍵或完全停用，先停止，改用能在規劃時指定鍵名的流程。 |

### 建置鍵與執行時機密

完整建置設定省略 `build_secret_keys` 時允許所有建置鍵，傳入鍵名陣列只允許列出的鍵，`[]` 全部停用。在更新建置設定的 API 傳入 `null` 可還原預設。執行時的 `--secret` 無法限制建置。

排隊中的建置已記錄核准時的鍵名。事後更改設定無法限制該次建置。`aigo deploy --git-url` 也無法指定建置鍵名清單。

### 只允許部分建置鍵時

1. 停止 CLI 上傳。先確認允許使用的鍵名和上傳內容，取得同意後改用主控台。
2. 新建服務時，在「上傳資料夾」或「從 Git 部署」表單找到「建置變數與機密資訊」。取消勾選「允許讀取所有現有和未來新增的建置變數」，只選核准的鍵。若要停用全部，取消勾選後不選任何鍵。
3. 既有服務先到「建置」檢查已儲存的設定。若需調整，先另行核准、儲存並重新讀取。再從該服務的「上傳資料夾或 .zip 檔」上傳，沿用已儲存的鍵名選擇。若要保留 Git 來源，請留在 Git 建置流程。
4. 上傳資料夾的規劃步驟已會傳送檔案。套用前核對來源、鍵名範圍和差異。無法確認設定時停止，不要改跑預設允許所有鍵的 CLI 指令。

## 執行步驟

1. 向使用者說明將上傳的內容、設定差異、存取範圍及費用，取得同意。使用 GitHub Actions 時另讀 [CI/CD](./ci-cd.md)。
2. 只執行與來源相符的命令。以下假設專案為 `shop`、服務為 `api`、埠為 `8080`。
3. 保存本次收據。若要對外提供服務，另外確認網路與存取需求。

### 目錄上傳

在乾淨且可信任的目錄核對檔案。打包略過 `.git`，讀取各層 `.gitignore` 與根目錄的 `.dockerignore`、`.aigoignore`。確認未把機密或本機產物納入。

```sh
aigo up . --project shop --service api --port 8080 --dockerfile Dockerfile
```

首次未指定路由時，服務只有叢集內位址。對外開放時優先在主控台服務頁的「網路」新增路由，可免重建。若改用 CLI，從與最後一次部署相同 commit 的乾淨目錄，使用完整原參數加上 `--route-host api.example.com`。需要登入時加 `--access-gated`。這會重新上傳、建置並部署，須先取得同意。

### 現成映像或 Git

兩者擇一。私有 Git 儲存庫先確認專案可讀取該來源。使用 `--secret` 時只傳專案中已存在的執行時鍵名。

```sh
aigo deploy --project shop --service api --image ghcr.io/org/api:1.2.0 --port 8080 --replicas 2 --secret DATABASE_URL
aigo deploy --project shop --service api --git-url https://github.com/org/api.git --git-revision main --build-backend railpack --port 8080
```

### Compose 與 Blueprint

僅匯出現況時，在新的私人目錄使用 `--export-blueprint`。匯出檔可能含有敏感設定。預覽時停在讀取與規劃。

```sh
aigo deploy --project shop --export-blueprint > aigo.toml
```

套用時擇一。Compose 預設會把可辨識的資料庫轉成受管資料庫，可對指定服務使用 `--no-managed-db` 保留原容器。

```sh
aigo deploy --project shop --compose docker-compose.yaml --env-file .env
aigo deploy --project shop --blueprint aigo.toml
```

## 成功判定

| 階段 | 證據 |
| --- | --- |
| 排入建置 | `aigo up` 輸出的 `build_runs` 內，按 `service_name` 找到這次的 `build_id`。 |
| 建置成功 | `aigo git builds` 的 `items` 中，同一 ID 的 `status` 為 `succeeded`。不可只取最新一筆。 |
| 寫入部署 | 該筆 `auto_deployed` 為布林值 `true`。直接部署映像則查部署收據及 `rollout.image`。 |
| 新版就緒 | 核對實際映像、已更新副本與就緒副本。直接部署映像時，`rollout.status` 為 `live` 表示新版已就緒。 |
| 應用可用 | 從預期網路測試應用回應，確認路由、TLS 和登入限制符合需求。內部服務不必新增公開路由。 |

```sh
aigo git builds --project shop --service api
aigo logs --project shop --service api --tail 100 --timestamps
```

## 失敗處理

- 未取得建置 ID、上傳中斷、409 或逾時時，先查建置清單與服務現況。不要直接重送上傳。
- `queued` 或 `running` 仍在進行。查詢失敗與清單中沒有該 ID 要分開處理，詳見 [CI 輪詢規則](./ci-cd.md#失敗處理)。
- `failed` 時查看 `error_summary` 和主控台服務頁「建置」的完整日誌。應用程式日誌只用於診斷執行中的服務。
- `succeeded` 但 `auto_deployed` 為 `false` 時，檢查 `error_summary`、較新的部署與支出上限。確認目標版本前不要手動覆蓋。
- 已寫入但尚未就緒時，先看副本、事件和探針。已就緒但無法連線時，再核對網路與存取限制。

需要重建 Git 版本、套用指定的成功建置或調整自動部署時，先核對來源與 ID，另取得同意後只執行所選操作。

```sh
aigo git rebuild --project shop --service api --revision main
aigo git deploy-build --project shop --service api --build "$BUILD_ID"
aigo git auto-deploy --project shop --service api --enabled true
```

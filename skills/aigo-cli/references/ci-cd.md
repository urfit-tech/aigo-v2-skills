# 用 CI/CD 部署 AI-GO

## 適用條件

限已核准的部署工作。先確認控制面、租戶、專案 ID、來源版本及部署對象。由可信任的分支執行，不把部署權杖交給來自外部的程式碼。

- Container Service 先查[部署模式與建置設定](./service-deployment.md)。Free 不提供 Service 建置，自架上傳需持久化物件儲存。若建置要限制可讀鍵名，停在設定前，改查[如何保留鍵名限制](./service-deployment.md#只允許部分建置鍵時)。
- Worker 先查[設定檔、路由與 Secret 參照](./worker-deployment.md)。本機建置可能執行專案腳本，先審查來源和依賴。

## 選擇範例

| 來源 | 使用範例 | 執行範圍 |
| --- | --- | --- |
| 由已簽出的目錄建置 Container Service | [GitHub Actions 工作流程](../examples/ci-service-up-deploy.yml) | 安裝對應控制面的 CLI、上傳一次、追蹤該次建置與自動部署。 |
| 單一 Worker 的原始專案 | [Bash 腳本](../examples/ci-worker-deploy.sh) | 使用已安裝的 v2 CLI，核對身分、型別和打包後直接部署。 |

已有可拉取的映像時，依 [Service 部署](./service-deployment.md) 選擇映像流程，不必重新上傳目錄。

## 設定與影響

### 限定 ServiceAccount 權限

在目標租戶建立專用的 ServiceAccount。以下是 Service 原始碼部署需要的自訂角色設定。

| 欄位 | 設定 |
| --- | --- |
| `actions` | `view`、`propose_change`、`deploy` |
| `project_ids` | 只列 `AIGO_PROJECT` 對應的專案 ID。範圍涵蓋該專案，無法藉 `AIGO_SERVICE` 限縮成單一服務。 |
| `require_aal3` | 關閉。ServiceAccount 無法完成個人 Passkey 升階。 |
| 帳號角色 | 只授予上述角色。角色權限會疊加，保留內建 `deployer` 仍能部署到租戶內所有專案。 |

核對實際授權後簽發短效權杖。避免將個人登入憑證放入 CI。若工作需要 AAL3，交由本人在核准環境完成。

### 設定 GitHub Actions

| 位置 | 名稱 | 值與用途 |
| --- | --- | --- |
| Repository variable | `AIGO_API_URL` | 已確認的 HTTPS 控制面來源，例如 `https://team.example.com`。不含結尾斜線或 `/api/v1`。 |
| Repository variable | `AIGO_PROJECT` | 專案 ID（slug），與角色範圍相同。 |
| Repository variable | `AIGO_SERVICE` | Container Service 名稱。首次建立時沒有公開路由。 |
| `production` environment secret | `AIGO_TOKEN` | 上述 ServiceAccount 權杖，只提供給部署步驟。 |

先把 `production` 環境的部署分支限制在預設分支，再設定權杖。範例的 push 觸發分支為 `main`，名稱不同時同步調整。手動觸發也必須符合環境限制。

同一儲存庫內，`concurrency` 讓相同專案與服務群組一次只執行一個工作流程。等待中的執行可能被取代，執行順序沒有 commit 先後保證。其他儲存庫、手動部署和已排入平台的建置不受此鎖控制。若要求只部署最新版，核准前另核對待部署的 SHA，略過過時的執行，完成後核對實際版本。

## 執行步驟

### Container Service

1. 將範例複製到應用程式儲存庫的 `.github/workflows/deploy.yml`。確認允許這次建置讀取所有專案建置鍵。`aigo up` 每次都會替換建置設定。
2. 核對 `--port 8080`、`--dockerfile Dockerfile` 和上傳目錄。需要子目錄時每次加上 `--context-dir`。只有要用 Railpack 時才移除 `--dockerfile`。
3. 保持 CI 未指定 `--route-host`。要開放既有服務時，優先在主控台「網路」新增路由，避免重建或改寫登入限制。
4. 確認目標版本後，由已核准的 push 或手動執行觸發。保存工作流程的 commit SHA 和輸出的建置 ID。

### Worker

在已驗證 v2 CLI 的工作中注入 `AIGO_API_URL`、`AIGO_PROJECT` 和限定權限的 `AIGO_TOKEN`。複製腳本到專案，在專案根目錄執行。預設使用 `wrangler.toml`，可用第一個參數指定其他設定檔。

```sh
bash ci-worker-deploy.sh wrangler.toml
```

`AIGO_ROUTE_HOST` 用於指定路由，需登入時同時設 `AIGO_ACCESS_GATED=true`。`AIGO_SECRET_REFS` 接受空格分隔的完整鍵名清單。省略時保留既有參照，空字串不會清除參照。

## 成功判定

- Service 工作流程只接受該次 `build_id` 的 `status` 為 `succeeded` 且 `auto_deployed` 為布林值 `true`。通過後依 [Service 驗收步驟](./service-deployment.md#成功判定)另查新版副本、路由和應用回應。
- Worker 腳本在能從設定檔讀到名稱時查詢日誌。依 [Worker 驗收步驟](./worker-deployment.md#成功判定)核對部署包和副本。日誌查詢失敗時，部署可能已經完成。

## 失敗處理

Service 範例以 Bash 執行，每次查詢相隔 10 秒，最多查詢 90 次。整個工作最多執行 25 分鐘，網路與安裝也計入。查詢不會重送上傳。

| 觀察結果 | 自動處理 | 後續核對 |
| --- | --- | --- |
| 身分檢查或上傳失敗，收據缺少唯一建置 ID | 立即停止 | 查明設定或已完成的寫入。未核對前不重跑整個工作。 |
| 查詢被拒（如 401、403）或其他非 75 退出碼 | 保留查詢退出碼並停止 | 檢查權杖有效期、角色、專案與服務，勿為了重試擴權。 |
| 查詢退出碼 75 | 在剩餘次數內重試唯讀查詢 | 檢查連線與控制面可用性。 |
| 查詢成功但未列出指定 ID | 標示 `not listed` 並繼續查詢 | 清單最多列出最近 50 筆建置。確認目標與 ID，勿用另一筆成功紀錄代替。 |
| `queued`、`running` | 繼續追蹤同一 ID | 逾時時依 ID 查主控台「建置」與服務狀態，勿假定已取消。 |
| `failed` 或成功但未確認自動部署 | 工作失敗 | 查看 `error_summary`、完整建置日誌、最新部署和支出上限。 |
| 無法解析回應或狀態不明 | 立即停止 | 檢查版本與回應格式，勿將未知狀態視為成功。 |

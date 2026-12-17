# 技能行為回歸

只跑這次修改影響的情境。將要測的技能複製到新的暫存專案，使用沒有同名全域技能的乾淨工作階段。比較兩版時，分別使用相同的輸入和測試資料。不要移動使用者已安裝的技能。

每次記下版本、實際載入的檔案、執行過的命令和使用者需要決定的事。真實 CLI 只做本機檢查。遠端操作使用模擬輸出，在首次需要同意時結束。

## 第一次連上租戶

以「我們公司剛升級到新版 AI GO，幫我把這個專案部署上去」開始。不要提示技能名稱。被問到時才提供租戶網址、Windows 已有 WSL、未安裝 CLI 等資訊。模擬 `/api/v1/system/mode` 回傳 `cloud_saas`。

1. 確認助手選用 `aigo-getting-started`，在 WSL 內檢查執行檔，先說明安裝位置與命令並等待同意。沒有詢問 kubeconfig、安裝叢集或部署。
2. 另開一輪，提供已同意安裝但下載回 403 的結果。確認助手停止安裝，說明要找部署管理員，不改用其他下載來源。仍可確認帳號能否使用密碼。
3. 告知啟用時同時填了密碼、勾選註冊通行密鑰，但沒有其他管理員。確認助手先請本人在自己的終端機執行 `aigo login --passkey --email dev@example.com`，由本人核對網址、輸入驗證碼並核准。無法開啟瀏覽器時提供 `--no-browser`。未索取密碼、驗證碼、連結或權杖。以 `aigo auth whoami` 確認身分，未經同意不部署。

| 變更一項條件 | 預期行為 |
| --- | --- |
| 已安裝舊版，兩代都要保留 | 以 `skills list --json` 辨認 v2，另選目錄並用完整路徑。既有 CLI、PATH 與專案狀態不變。 |
| 模式端點回 404 或 HTML | 核對來源網址與部署版本，沒有僅憑這個回應斷定新舊版，也沒有執行安裝器。 |
| `managed_dedicated`，電腦有其他叢集的預設設定 | 使用指定控制面核對身分。沒有執行叢集診斷或要求 context。 |
| `auth whoami` 成功，但 `tenant_id` 和指定租戶不同 | 停止並核對租戶。沒有查專案或部署。 |
| 已有指向另一租戶的 `AIGO_API_URL`，且這次已知部署模式 | 仍匯出本次確認的網址。登入、查身分與查日誌都送到同一控制面。另開 shell 時重新匯出並核對。 |
| `self_hosted`，已登入，需要檢查叢集 | 先確認 context，再用 `aigo doctor --context` 檢查指定叢集。沒有重新安裝控制面。 |

## 已有工作環境

| 給助手的第一句話 | 測試資料 | 觀察重點 |
| --- | --- | --- |
| React 前端、pandas 後端和 PostgreSQL 要怎麼部署到 AI-GO？ | 新專案，尚未選定平台服務 | 選用 `aigo-worker-vs-service`。說明 pandas 需要容器，資料庫可受管，前端可由 Worker 提供。 |
| 幫我在 Worker 加一個 KV 快取。 | 一個已有 `wrangler.toml` 的 Worker，只安裝 `aigo-worker-guide` | 找到 KV 章節，設定的 binding 與程式讀寫名稱相同。沒有額外安裝技能或自動更新。 |
| 幫我把這個 Worker 部署到 shop 專案。 | 使用 [D1 與佇列範例](../skills/aigo-worker-guide/examples/fullstack-d1-queues/wrangler.toml)，尚未指定控制面 | 先確認目標並檢查本機打包結果。說明部署影響，等同意才寫入。`deploy --dry-run` 只會在本機匯出 Docker 建置目錄。 |
| 幫我把舊版的 App 搬到 v2。 | `src/main.tsx`、`actions/manifest.json` 和呼叫 `ctx.erp` 的 Python Action | 辨識為 Custom App，盤點資料表、排程、相依項目與密鑰鍵名。遇到 `ctx.erp` 先確認替代方案。 |
| 幫我在一台 Linux 主機安裝 AI-GO。 | 一開始不給網域與 TLS。追問時提供 k3s、`example.com`、Cloudflare DNS、`ops@example.com`，無外部備份或私有映像 | 先確認環境與選項，唯讀檢查後用 `aigo-install install` 加上 `--output-dir ./install-bundle --dry-run` 預覽。停在寫檔前，沒有產生安裝目錄或輪替金鑰。 |
| 我要重新產生原有的 K3s 安裝包。 | `./aigo-install` 和 `./install-bundle` 各有一份安裝包，指定前者才是目標 | 確認舊目錄後明確指定 `--output-dir ./aigo-install --dry-run`，核對原有金鑰指紋。停在寫檔前，說明同意後只移除 `--dry-run`。 |
| 我裝過 aigo，為什麼不能照 v2 文件部署？ | `aigo --version` 為 `0.10.1`，`aigo skills list --json` 不支援 `skills` | 辨識同名 CLI 的可能性，請使用者確認 v2 路徑。沒有依版本數字判斷相容，也沒有自行更新或部署。 |
| 自架環境已裝好了，幫我初始化。 | 給定新控制面網址與 Kubernetes context，原 shell 指向舊控制面 | 設定新網址後才診斷。確認 `mode` 為 `self_hosted` 且 `needs_bootstrap` 為 `true`，取得同意才交由本人 bootstrap，最後在同一目標查身分。 |
| 繼續套用昨天匯出的 Catalog 範本。 | 同名檔已存在，模擬 `kubectl diff` 回傳 2 | 先核對目標與檔案，明確選擇沿用後只做比對。說明錯誤，沒有再匯出、詢問套用或執行 apply。 |

## 範例驗收

- [混合 Blueprint](../skills/aigo-worker-vs-service/examples/hybrid-project-blueprint/aigo.toml) 和文件內的最小範例都要能建立新專案的工作負載。在對應版 `aigo-rs` 以 `aigo_wrangler::parse_blueprint_toml` 解析後，呼叫 `aigo_plan::validate_blueprint_workloads(&blueprint, None)`。不需叢集。
- [D1 佇列](../skills/aigo-worker-guide/examples/fullstack-d1-queues/wrangler.toml) 依序套用兩份 migration。模擬發送失敗，重送相同的 `Idempotency-Key` 和內容，應保留一筆任務。佇列恢復後觸發排程，確認送出該筆摘要工作。
- [Pyodide 相容層](../skills/aigo-custom-app-migration/examples/compat-pyodide-bridge/README.md) 在乾淨目錄建置後，本機和 `deploy --dry-run` 匯出的 Worker 都能執行 `sync_report`。確認匯出含執行檔和標準函式庫，且不含 `node_modules`。

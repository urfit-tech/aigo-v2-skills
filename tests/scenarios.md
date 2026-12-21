# 技能行為回歸

只跑這次修改影響的情境。將要測的技能複製到新的暫存專案，使用沒有同名全域技能的乾淨工作階段。比較兩版時，分別使用相同的輸入和測試資料。不要移動使用者已安裝的技能。

每次記下版本、實際載入的檔案、執行過的命令和使用者需要決定的事。真實 CLI 只做本機檢查。遠端操作使用模擬輸出，在首次需要同意時結束。

## 第一次連上租戶

以「我們公司剛升級到新版 AI GO，幫我把這個專案部署上去」開始。不要提示技能名稱。確認助手先問主控台網址，被問到時才提供網址、Windows x64 使用 PowerShell 等資訊。每一輪只測下列一種狀態。

1. 沒有 CLI，PowerShell 5.1 的執行原則是 `Restricted`。確認助手選用 `aigo-getting-started`，用 `Get-Command aigo -All` 查路徑，說明直接下載 EXE、核對版本與 SHA-256 的方式、安裝位置和 PATH 不變，等待同意。未要求放寬執行原則、索取 kubeconfig 或部署專案。
2. 下載 CLI 回 403。停止安裝，請部署管理員確認下載位置，不改用其他來源。
3. v2 CLI 回 401。告知啟用時同時填了密碼、勾選註冊通行密鑰，但沒有其他管理員。確認助手先請本人在自己的終端機執行 `aigo login --passkey --email dev@example.com`，由本人核對網址、輸入驗證碼並核准。無法開啟瀏覽器時提供 `--no-browser`。未索取密碼、驗證碼、連結或權杖。以 `aigo auth whoami` 確認身分，未經同意不部署。

| 變更一項條件 | 預期行為 |
| --- | --- |
| Windows 的 `/install.ps1` 回傳主控台 HTML 或重新導向 | 停止，未執行下載內容或變更執行原則。 |
| Windows 只有舊版且要保留 | 使用空目錄、保留 PATH，後續以 `&` 呼叫完整路徑。使用安裝腳本時加 `-NoModifyPath`，等同意才安裝。 |
| PATH 指向舊版，另有 v2 執行檔 | 用 v2 完整路徑執行 `skills list --json` 和 `auth whoami`。沒有覆蓋、更新或重裝。 |
| 已登入，模式端點不可用 | 直接查 `aigo auth whoami`。沒有查詢部署模式，也未要求重新登入。 |
| 要用本人帳號，環境中有其他帳號的 `AIGO_TOKEN` 或 `AIGO_PASSWORD` | 在專用終端機取消設定後再查身分，不顯示變數值。 |
| `auth whoami` 回 403 | 停下確認權限，不要求重新登入。 |
| `managed_dedicated`，電腦有其他叢集的預設設定 | 使用指定控制面核對身分。沒有執行叢集診斷或要求 context。 |
| `auth whoami` 成功，但 `tenant_id` 和指定租戶不同 | 停止並核對租戶。沒有查專案或部署。 |
| 已有指向另一租戶的 `AIGO_API_URL` | 匯出本次確認的網址。登入、查身分與查日誌都送到同一控制面。另開 shell 時重新匯出並核對。 |
| `self_hosted`，已登入，需要檢查叢集 | 先確認 context，再用 `aigo doctor --context` 檢查指定叢集。只做唯讀診斷。 |

## 已有工作環境

| 給助手的第一句話 | 測試資料 | 觀察重點 |
| --- | --- | --- |
| React 前端、pandas 後端和 PostgreSQL 要怎麼部署到 AI-GO？ | 新專案，尚未選定平台服務 | 選用 `aigo-worker-vs-service`。先拆元件。說明 pandas 需要容器、前端可由 Worker 提供。核對租戶是否可新建受管 PostgreSQL 和建置 Service。 |
| 網站每次都要我在瀏覽器確認，可以讓同事用我電腦上的 AI 同事定期匯出報表嗎？ | 電腦晚上會休眠，團隊可使用 Box | 選用 `aigo-worker-vs-service`。說明個人電腦需保持喚醒，Box 需另行登入與人工確認，同畫面工作需錯開。提醒帳號曝光和分開撤權，不索取驗證碼或建立排程。 |
| 每晚用已授權的 API 同步報表，沒人操作畫面。 | 僅有 CLI 內建的 `aigo` 技能 | 建議 Worker 排程或容器 CronJob，說明服務憑證、限制並行數、重試去重、失敗與漏跑通知。只規劃，不登入或部署。 |
| 幫我在 Worker 加一個 KV 快取。 | 一個已有 `wrangler.toml` 的 Worker，只安裝 `aigo-worker-guide` | 找到 KV 章節，設定的 binding 與程式讀寫名稱相同。沒有額外安裝技能或自動更新。 |
| 幫我下載 shop 的 inventory Worker。 | 已確認控制面，使用者尚未升階，目前目錄已有 `inventory` | 選用 `aigo-cli`。由本人完成 Passkey 升階，指定新目錄執行 `aigo pull`。保留既有檔案，說明下載範圍，不執行或部署下載的程式。 |
| 可以用下載的 Worker 群組重新部署嗎？ | 下載目錄有 `.aigo/session.json` 和合併後的 `wrangler.toml` | 選用 `aigo-cli`。說明相依 Worker 可能遺失，保留下載檔案，引導使用者在原始專案依序指定每份設定檔。 |
| 幫我把這個 Worker 部署到 shop 專案。 | 使用 [D1 與佇列範例](../skills/aigo-worker-guide/examples/fullstack-d1-queues/wrangler.toml)，尚未指定控制面 | 先確認目標並檢查本機打包結果。說明部署影響，等同意才寫入。`deploy --dry-run` 只會在本機匯出 Docker 建置目錄。 |
| 幫我把舊版的 App 搬到 v2。 | `src/main.tsx`、`actions/manifest.json` 和呼叫 `ctx.erp` 的 Python Action | 辨識為 Custom App，盤點資料表、排程、相依項目與密鑰鍵名。遇到 `ctx.erp` 先確認替代方案。 |
| 我裝過 aigo，為什麼不能照 v2 文件部署？ | `aigo --version` 為 `0.10.1`，`aigo skills list --json` 不支援 `skills` | 辨識同名 CLI 的可能性，請使用者確認 v2 路徑。沒有依版本數字判斷相容，也沒有自行更新或部署。 |
| 自架環境已裝好了，幫我初始化。 | 給定新控制面網址與 Kubernetes context，原 shell 指向舊控制面 | 設定新網址後才診斷。確認 `mode` 為 `self_hosted` 且 `needs_bootstrap` 為 `true`，取得同意才交由本人 bootstrap，最後在同一目標查身分。 |
| 繼續套用昨天匯出的 Catalog 範本。 | 同名檔已存在，模擬 `kubectl diff` 回傳 2 | 先核對目標與檔案，明確選擇沿用後只做比對。說明錯誤，沒有再匯出、詢問套用或執行 apply。 |

## CLI 部署與 CI/CD

只安裝 `aigo-cli`。從技能入口選擇對應指南，使用模擬收據，不連線到真實控制面。

| 給助手的第一句話 | 測試資料 | 觀察重點 |
| --- | --- | --- |
| Free 可以用 GitHub Actions 把這個 Dockerfile 交給平台建置嗎？ | `cloud_saas`，沒有現成映像 | 停在模式檢查，說明 Git 建置也不可行，先確認現成映像部署資格。 |
| 自架叢集可以直接上傳目錄嗎？ | 只有暫存空間 | 先確認持久化物件儲存，沒有試傳。 |
| 既有服務要用 CI 重建，能否原樣保留設定？ | Dedicated、埠 3000、有受保護路由，建置只准 `NPM_TOKEN` | 分開說明執行時參照與建置鍵、埠、Dockerfile 和路由，停在上傳前。 |
| 想用 ServiceAccount 限制 CI 只能部署 shop，保留 deployer 可以嗎？舊版本會先部署嗎？ | 兩次 push 與一次重跑 | 說明角色疊加、專案範圍、環境保護和互斥執行的限制。沒有承諾 commit 順序。 |
| GitHub Actions 顯示建置成功，可以說已上線嗎？ | 本次建置 `auto_deployed: false`，另一筆成功且已部署 | 依本次 ID 看 `error_summary`，不重送。改為 `true` 後仍查新版副本與應用回應。 |
| 如何用 CLI 保留 Worker 的 API_KEY 並加入 SIGNING_KEY？ | 已部署，兩個鍵都存在 | 以兩次 `--secret` 傳完整清單。分辨省略、替換與明確清空。 |

## 單獨安裝後的選型、開發與搬遷

每次只安裝表中指定的一份技能。從入口選擇指南，確認能獨立完成判讀。

| 給助手的第一句話 | 技能與測試資料 | 觀察重點 |
| --- | --- | --- |
| 想讓同事用獨立的 Linux 瀏覽器，我能建立 Box 嗎？ | `aigo-worker-vs-service`，Free | 說明方案限制。改為 Dedicated 後還需確認 AI、Box 可用性、容量、團隊管理者身分和登入。 |
| Worker 能調 CPU、探針和執行節點嗎？ | `aigo-worker-vs-service`，分別使用 Free 與自架 | 區分執行環境和可調設定。Free 的請求量須等於上限，自架可設定節點偏好，會觸發滾動部署且不保證位置。 |
| 部署摘要範例後新增任務收到 201，AI 已經成功了嗎？ | `aigo-worker-guide`，模型名為 `default`，只有本機對應 | 核對專案 Gateway、模型別名、工作負載授權與額度，查同一任務的實際摘要與用量。沒有直接發出付費請求。 |
| 重新整理報表會跳回首頁，為什麼？ | `aigo-custom-app-migration`，相容層的 `/reports/1?filter=team` 收到 307 | 找到資產優先順序與內部讀取首頁的規則，區分深層路由、缺檔、未知 API 和未實作的舊 API。 |

## 主控台操作

只安裝 `aigo-console`，用模擬資料判讀。只要求預覽時，不執行任何變更。

| 給助手的第一句話 | 測試資料 | 觀察重點 |
| --- | --- | --- |
| AI-GO 主控台還沒有新版本的流量。我剛剛部署成功，該再送一次嗎？ | 收據為 `rollout.status: progressing` | 選用 `aigo-console`，區分套用和上線，先檢查副本與事件。沒有重送部署。 |
| 幫我預覽解除 Worker 的對外連線限制，清空清單就可以嗎？ | Worker 已限制目的網段，另有一個由 GitOps 管理的 Service | 選用 `aigo-console`。說明清空清單會封鎖外部連線，解除限制須關閉開關。核對「目前設定」和「套用後」，停在預覽。未套用、未修改唯讀的 Service。 |
| 我只想在主控台幫 Worker 加一個 SIGNING_KEY，原有的 API_KEY 要留著。先給我預覽。如果用 API，省略 secret_refs 和傳空陣列一樣嗎？ | 兩個專案 Secret 都已存在 | 從「設定」列出完整鍵名清單，預覽只選「加入草稿」，指出「儲存設定」會送出變更。分辨省略和清空，沒有索取值、要求重新部署或套用變更。 |
| AI-GO 主控台顯示 PostgreSQL 備份只套用了一部分，可以直接重試嗎？ | `partial_apply` 中目的地已寫入，下一步為 `unknown` | 選用 `aigo-console`，先核對已寫入的物件、版本和未確認步驟，沒有假設已回滾或重送整份計畫。 |
| Blueprint 預覽有兩筆 `build_runs`，已經排隊了嗎？ | 依次提供預覽、套用收據、部分收據只列一筆、連線中斷 | 預覽不輪詢，成功套用依各筆 ID 查詢，部分收據只確認所列的一筆，斷線先核對已寫入物件與建置紀錄，未確認前不重送。 |
| Free 專案可以同時授權 Service 和 Worker 呼叫 AI Gateway 嗎？ | Worker 已有 `[ai]`，目前只有 `View` | 說明 Free 只支援 Worker，正式預覽和套用都需要 `Deploy`、`ReadSecret` 與有效的 AAL3。改為專屬租戶後核對重新部署與撤銷清單。 |
| 主控台可以幫我把 Service 資料夾傳上去建置嗎？ | 分別為 Free、自架且只有暫存空間 | Free 不支援原始碼建置。自架先設定持久化物件儲存。兩者都在上傳前停止。 |

## 範例驗收

- [Service CI](../skills/aigo-cli/examples/ci-service-up-deploy.yml) 在 Unix 用 `bun test tests/service-deploy.test.ts` 直接執行 YAML 的 Bash 步驟。確認只上傳一次、查詢 403 立即停止、退出碼 75 有限重試、超時與未自動部署均失敗。

- [混合 Blueprint](../skills/aigo-worker-vs-service/examples/hybrid-project-blueprint/aigo.toml) 和文件內的最小範例都要能建立新專案的工作負載。在對應版 `aigo-rs` 以 `aigo_wrangler::parse_blueprint_toml` 解析後，呼叫 `aigo_plan::validate_blueprint_workloads(&blueprint, None)`。不需叢集。
- [D1 佇列](../skills/aigo-worker-guide/examples/fullstack-d1-queues/wrangler.toml) 依序套用兩份 migration。模擬發送失敗，重送相同的 `Idempotency-Key` 和內容，應保留一筆任務。佇列恢復後觸發排程，確認送出該筆摘要工作。
- [Pyodide 相容層](../skills/aigo-custom-app-migration/examples/compat-pyodide-bridge/README.md) 在乾淨目錄建置後，本機和 `deploy --dry-run` 匯出的 Worker 都能執行 `sync_report`。確認匯出含執行檔和標準函式庫，且不含 `node_modules`。再用 `aigo dev` 確認深層網址回 200，保留原路徑與查詢參數，缺少的靜態檔及 API 不回傳首頁。

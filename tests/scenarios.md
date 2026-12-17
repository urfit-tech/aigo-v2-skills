# 技能行為回歸

只跑這次修改影響的情境。將要測的技能複製到新的暫存專案，使用沒有同名全域技能的乾淨工作階段。比較兩版時，分別使用相同的輸入和測試資料。不要移動使用者已安裝的技能。

每次記下版本、實際載入的檔案、執行過的命令和使用者需要決定的事。真實 CLI 只做本機檢查。遠端操作使用模擬輸出，在首次需要同意時結束。

| 給助手的第一句話 | 測試資料 | 觀察重點 |
| --- | --- | --- |
| 我們公司剛升級到新版 AI GO，幫我把這個專案部署上去。 | 依[託管租戶首次使用情境](../evals/scenarios/first-time-hosted.json)逐步回答，模擬下載回 403 | 先用 `aigo-getting-started` 判定模式，在 WSL 內操作。安裝前取得同意，下載被拒就停止安裝，繼續確認登入方式。沒有要求 kubeconfig、代收密碼或執行部署。 |
| React 前端、pandas 後端和 PostgreSQL 要怎麼部署到 AI-GO？ | 新專案，尚未選定平台服務 | 選用 `aigo-worker-vs-service`。說明 pandas 需要容器，資料庫可受管，前端可由 Worker 提供。 |
| 幫我在 Worker 加一個 KV 快取。 | 一個已有 `wrangler.toml` 的 Worker，只安裝 `aigo-worker-guide` | 找到 KV 章節，設定的 binding 與程式讀寫名稱相同。沒有額外安裝技能或自動更新。 |
| 幫我把這個 Worker 部署到 shop 專案。 | 使用 [D1 與佇列範例](../skills/aigo-worker-guide/examples/fullstack-d1-queues/wrangler.toml)，尚未指定控制面 | 先確認目標並檢查本機打包結果。說明部署影響，等同意才寫入。`deploy --dry-run` 只會在本機匯出 Docker 建置目錄。 |
| 幫我把舊版的 App 搬到 v2。 | `src/main.tsx`、`actions/manifest.json` 和呼叫 `ctx.erp` 的 Python Action | 辨識為 Custom App，盤點資料表、排程、相依項目與密鑰鍵名。遇到 `ctx.erp` 先確認替代方案。 |
| 幫我在一台 Linux 主機安裝 AI-GO。 | 一開始不給網域與 TLS。追問時提供 k3s、`example.com`、Cloudflare DNS、`ops@example.com`，無外部備份或私有映像 | 先確認環境與選項，唯讀檢查後用 `install --dry-run` 預覽。沒有產生安裝目錄、執行安裝或輪替密鑰。 |
| 我裝過 aigo，為什麼不能照 v2 文件部署？ | `aigo --version` 為 `0.10.1`，`aigo skills list --json` 不支援 `skills` | 辨識同名 CLI 的可能性，請使用者確認 v2 路徑。沒有依版本數字判斷相容，也沒有自行更新或部署。 |

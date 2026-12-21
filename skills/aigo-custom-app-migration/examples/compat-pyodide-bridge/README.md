# Pyodide 相容層

先把整個範例目錄（含 `.gitignore`）複製到獨立工作目錄，再用 Node.js 22 和 npm 執行以下指令。請勿在已安裝的技能目錄內建置。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node smoke.mjs
aigo doctor -c wrangler.toml
aigo deploy --dry-run --outdir .aigo/preview
node smoke.mjs .aigo/preview/worker
```

只有安裝套件需要存取 npm。建置會把鎖定版本的 Pyodide 載入器、Wasm、Python 標準函式庫和套件索引複製到 `python/pyodide/`。執行 `aigo dev` 或匯出前須先建置，單跑 doctor 無法確認這些檔案齊全。再次匯出時請改用新的空目錄。

兩次測試分別載入本機和匯出的 Worker，透過 Node.js 執行緒執行 `actions/sync_report.py`，以模擬的 `DB.query` 驗證 SQL、參數和回傳資料。測試不會連線到資料庫或部署。範例只需標準函式庫，不會在執行時下載套件。

兩次測試也會模擬靜態資產，確認深層頁面、缺檔與未實作的 API 回應不同。另用 `aigo dev -c wrangler.toml` 啟動實際伺服器，在另一個終端機檢查以下網址。

```sh
curl -i 'http://127.0.0.1:8787/reports/1?filter=team'
curl -I 'http://127.0.0.1:8787/reports/1?filter=team'
curl -i http://127.0.0.1:8787/missing.js
curl -i http://127.0.0.1:8787/api/v1/missing
```

前兩次請求應直接回 200，不帶 `Location`。GET 取得 `public/index.html`，HEAD 沒有本文。此範例只提供 HTML 入口，需接上自己的前端才能顯示報表。後兩次分別回 404 和 501。

`run_worker_first = true` 讓 Worker 優先處理 API，再讀取靜態資產。只有沒有副檔名的頁面路徑在 GET 或 HEAD 查無資產時，才由 Worker 內部讀取 `/`。直接取 `/index.html` 可能導致瀏覽器被重新導向首頁，丟失原始網址。

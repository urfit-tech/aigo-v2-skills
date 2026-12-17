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

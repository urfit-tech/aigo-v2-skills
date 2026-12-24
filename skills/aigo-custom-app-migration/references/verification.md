# 驗證與上線

## 適用條件

確認[搬遷策略與相依清單](./assessment.md)，準備獨立工作目錄、Node.js 22、v2 CLI 與測試資料。建置前檢查來源與腳本。先隔離寄信、排程、付費 AI 與其他有副作用的操作。

## 選擇驗證路徑

| 策略 | 額外檢查 |
| --- | --- |
| A，TypeScript 原生重構 | [原生 Worker](../examples/native-spa-pg/src/index.ts)的資料表、角色、簽署下載、排程與 IAP。 |
| B，Pyodide 相容層 | [執行緒橋接](../examples/compat-pyodide-bridge/src/engine.mjs)、[Python 載入](../examples/compat-pyodide-bridge/src/python-thread.mjs)、舊 API 和 SPA。必須實際執行 Action。 |
| 外部會員登入（`external`） | 依[外部會員登入範例](../examples/external-app-auth/README.md)執行 `bun smoke.ts`。用測試會員核對舊密碼登入、換發、登出和停用，再比對新舊會員筆數。 |

## 設定與影響

### 策略 B 的執行環境

- `aigo-node22` 沒有 `WebAssembly.Suspending` (JSPI)，但完整支援 `node:worker_threads`、`SharedArrayBuffer` 與 `Atomics.wait`。請將 Pyodide 跑在獨立 worker thread，讓同步的 `ctx.*` 透過 `SharedArrayBuffer` + `Atomics.wait` 阻塞等待主執行緒完成非同步 Binding RPC。
- Worker thread 內呼叫 `loadPyodide` **必須**自訂 `stdout` 與 `stderr` callback，否則預設寫入 fd 會拋出 `"fd" argument must be of type number`。
- **禁止**在 `wrangler.toml` 宣告 `[wasm_modules]` 載入 Pyodide（會觸發 Worker Wasm 預編譯錯誤）；將精簡版 Pyodide 與實際 `import` 到的 `.whl` 依範例的 `[[rules]]` 作為一般檔案隨部署包讀取。
- 用靜態 import 掃描**只打包該 App 實際用到的 wheels**，減少上傳量、儲存用量與啟動時的解包時間。`aigo deploy` 仍會拒絕符號連結（symlink）。

遠端寫入前先保存原路由、版本和資料復原方式。規劃何時暫停舊排程和啟用新排程，避免重複執行。

## 執行步驟

策略 B 先在獨立目錄依[建置與測試指引](../examples/compat-pyodide-bridge/README.md)執行 `npm ci --ignore-scripts --no-audit --no-fund`、`npm run build` 和 `node smoke.mjs`。在 `aigo deploy --dry-run` 匯出的 Worker 再跑一次。單跑 doctor 無法確認 Pyodide 檔案是否齊全。

1. **離線打包與靜態檢查**：
   ```sh
   aigo doctor -c wrangler.toml --json
   ```
   確認 `bundle.status` 為 `ok`，並用 `bundle.files` 和 `bundle.bytes` 檢查是否打包了多餘的相依套件。
2. **本機開發與排程實測**：
   ```sh
   aigo dev -c wrangler.toml --test-scheduled
   ```
   - 開啟瀏覽器驗證 SPA 載入、前端深層路由重新整理（SPA fallback）、資料查詢與寫入。
   - 驗證未授權欄位／跨表讀寫會被正確拒絕（403/400）。
   - 若有 Cron，呼叫 `http://127.0.0.1:8787/__scheduled?cron=<encoded-cron>` 驗證 `scheduled()` 分派。

3. **核對上線條件**。依[控制面與身分](../SKILL.md#連線到平台前)檢查租戶、專案、網域、路由門禁和 Secret 鍵名。只做本機測試或評估時在此之前停止。說明變更、資料風險及復原方式。
4. **取得明確同意後部署並查日誌**。以下是 `internal` 原生範例，使用 `--access-gated` 和 `STORAGE_SIGNING_KEY`。若有其他參照，需逐一重複指定 `--secret` 列出完整清單。外部應用需實作獨立登入且不啟用 IAP。換成實際專案、路由和 Worker 名稱。

```sh
aigo deploy --project shop -c wrangler.toml --route-host app.example.com --access-gated --secret STORAGE_SIGNING_KEY
aigo logs --project shop --service crm-portal --tail 100 --timestamps
```

## 成功判定

- 相容層本機與匯出目錄都通過 `sync_report` 和 SPA 測試。依[深層路由驗收](./frontend-and-access.md#成功判定)另在實際開發伺服器測試。
- 確認新版就緒、登入方式、欄位授權、檔案下載與排程結果。逐項核對遷移清單，記錄尚未實測的功能。只有切換及驗收完成後才依核准範圍停用舊環境。

## 失敗處理

- Action 無法載入時，先核對工作執行緒、套件、路徑和匯出包內檔案，對照[舊版方法](./ctx-and-routes-mapping.md)確認已實作的範圍。
- 發現授權、資料或排程差異時停止切換，核對兩邊已寫入的資料和正在執行的工作。先確認復原方案再改動路由或排程，不重送結果不明的操作。

# 載入契約

每份技能文件的用途與載入時機。`SKILL.md` 在技能觸發時載入；其他檔案只在符合「載入時機」時讀，
不要一次全讀。新增、搬移或刪除檔案時同步改這張表，`scripts/check_docs.py` 會比對表與實際檔案。

| 檔案 | 所屬技能 | 用途 | 載入時機 |
| --- | --- | --- | --- |
| `skills/aigo-getting-started/SKILL.md` | aigo-getting-started | 第一次使用的起手流程：模式判定、取得 CLI、帳號的登入方式、登入與核對 | 技能觸發時 |
| `skills/aigo/SKILL.md` | aigo | 用 CLI 與 kubectl 維運叢集的流程與停下來問的條件 | 技能觸發時 |
| `skills/aigo-install/SKILL.md` | aigo-install | 安裝 AI-GO 的流程與必須由使用者決定的事 | 技能觸發時 |
| `skills/aigo-cli/SKILL.md` | aigo-cli | CLI 的安全守則與各類操作流程 | 技能觸發時 |
| `skills/aigo-cli/references/errors-and-next-steps.md` | aigo-cli | 實際重現過的錯誤訊息與下一步，以及對使用者說明的通則 | 指令失敗、不確定下一步時 |
| `skills/aigo-cli/references/command-reference.md` | aigo-cli | 全部指令與旗標的對照表 | 要確認某個指令的旗標或是否唯讀時 |
| `skills/aigo-cli/examples/ci-worker-deploy.sh` | aigo-cli | CI 裡部署 Worker 的腳本範本 | 要寫 CI 部署腳本時 |
| `skills/aigo-cli/examples/catalog-template-rollout.sh` | aigo-cli | 匯出並套用 Catalog 範本的腳本範本 | 要用腳本套用 Catalog 範本時 |
| `skills/aigo-worker-guide/SKILL.md` | aigo-worker-guide | Worker 的執行模型、功能清單、不支援項目與開發流程 | 技能觸發時 |
| `skills/aigo-worker-guide/references/bindings-reference.md` | aigo-worker-guide | 各 Binding 的設定語法、呼叫範例與錯誤處理 | 要設定或呼叫某個 Binding 時，只讀對應章節 |
| `skills/aigo-worker-guide/references/runtime-and-wrangler.md` | aigo-worker-guide | 環境變數、模組規則、多 Worker 群組與資料遷移設定 | 要調整 wrangler 設定或排查建置問題時 |
| `skills/aigo-worker-guide/examples/fullstack-d1-queues` | aigo-worker-guide | SPA、D1 與 Queues 的可執行範例 | 要從零建立同類型專案時 |
| `skills/aigo-worker-guide/examples/durable-object-realtime` | aigo-worker-guide | Durable Object 即時連線的可執行範例 | 要做 WebSocket 或有狀態協作時 |
| `skills/aigo-worker-vs-service/SKILL.md` | aigo-worker-vs-service | 工作負載選型的對照表與決策流程 | 技能觸發時 |
| `skills/aigo-worker-vs-service/examples/hybrid-project-blueprint` | aigo-worker-vs-service | Worker 與 Service 混合架構的 Blueprint 範例 | 決定採混合架構、要寫 `aigo.toml` 時 |
| `skills/aigo-custom-app-migration/SKILL.md` | aigo-custom-app-migration | 舊版 Custom App 的盤點、策略選擇、遷移規範與上線檢核 | 技能觸發時 |
| `skills/aigo-custom-app-migration/references/ctx-and-routes-mapping.md` | aigo-custom-app-migration | 舊版 `ctx` 方法與路由對應到 Worker 的對照表 | 改寫或相容執行某支 Action 時 |
| `skills/aigo-custom-app-migration/examples/native-spa-pg` | aigo-custom-app-migration | 原生重構路徑的可執行範例 | 選了原生重構時 |
| `skills/aigo-custom-app-migration/examples/compat-pyodide-bridge` | aigo-custom-app-migration | Pyodide 相容層路徑的可執行範例 | 選了相容層時 |
| `skills/aigo-issue-report/SKILL.md` | aigo-issue-report | 平台問題回報的啟動條件、流程與指令 | 技能觸發時 |
| `skills/aigo-issue-report/references/pre-report-self-grill.md` | aigo-issue-report | 回報前六輪自審與已排除清單的格式 | 決定要不要回報之前 |

每個技能目錄另外帶 `VERSION`、`compat.json`、`scripts/check_update.py`，由 `scripts/sync_shared.py` 複製，不在本表。

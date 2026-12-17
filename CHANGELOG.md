# 變更紀錄

## 0.5.3

- 新增 Container Service 的 GitHub Actions 範例。預設用 `aigo up` 上傳原始碼，由平台建置與部署；映像要放在自己的 registry 時，改用 aigo-builder 建映像再透過 API 更新服務的 `image`，並說明節點架構與私有映像的拉取設定。

## 0.5.2

- Windows x64 可在禁止執行腳本的 PowerShell 中直接下載並核對 CLI，保留舊版和原有 PATH。
- 登入時可用 `Ctrl+C` 直接取消隱藏輸入。
- 文件檢查涵蓋 PowerShell 範例和以 `& $cli` 執行的指令。

## 0.5.1

- Windows x64 可直接用 PowerShell 安裝、登入和更新 v2 CLI。新增保留舊版執行檔與 PATH 的做法。

## 0.5.0

- 移除自架平台的安裝技能。其餘六個技能仍涵蓋本機 CLI 安裝、租戶登入、開發、部署與維運。
- 首次連線直接核對現有登入身分，省去部署模式查詢。需要登入時可選通行密鑰或密碼。
- `check-cli.ts` 現在只檢查 `aigo`，可指定一個執行檔路徑。

## 0.4.3

- 修正預演與實際寫檔可能使用不同目錄的問題。

## 0.4.2

- 各技能在操作控制面前統一匯出 `AIGO_API_URL`。登入、部署和查日誌沿用已核對的目標。
- Catalog 部署腳本只保留成功的匯出，重用舊檔需指定 `REUSE_EXPORT=true`。比對失敗或沒有變更時停止，只有確認過的差異會套用。
- 修正混合專案 Blueprint 的 Valkey 版本、備份排程與磁碟副本設定。更新 Durable Object 複製、Workflow 匯入和 Worker 環境變數。
- D1 範例新增 `0002_summary_outbox.sql`，升級前先套用。佇列失敗時由排程補送，重試建立任務可沿用 `Idempotency-Key`。
- Pyodide 範例附上可重現的建置流程，能在本機和匯出的 Worker 執行原有 Python Action。

## 0.4.1

- 第一次連線先確認租戶與 CLI。補上 Windows 使用 WSL、兩代 CLI 分開安裝及登入失敗時的處理方式。
- 託管租戶只需核對控制面身分，檢查自管叢集時才指定 Kubernetes context。
- Worker 文件改用實際打包檔案數和位元組數評估用量，移除過時的單檔與整包大小上限。

## 0.4.0

- 按工作內容列出技能入口，補上單獨安裝、檢查更新與辨認同名 CLI 的方式。
- CI 在 Linux 與 Windows 檢查外掛版本、技能入口、參考文件與範例設定。
- 維護者可用本機 v2 CLI 比對內嵌技能，並核對文件中的指令和旗標。
- 更新交由安裝工具管理。客服回報技能改為獨立安裝。

## 0.3.0

新增 `aigo-getting-started`，涵蓋 CLI 安裝、登入、舊版升級與租戶核對。維運和 CLI 指南分開說明線上託管與自管叢集的診斷步驟。

## 0.2.0

加入技能更新與客服回報工具。

## 0.1.0

收錄 AI-GO 維運、CLI、Worker 開發、工作負載選型與 Custom App 搬遷等技能。

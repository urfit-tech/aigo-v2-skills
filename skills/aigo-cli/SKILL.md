---
name: aigo-cli
description: >-
  使用 AI-GO v2 的 aigo CLI 登入、查專案與日誌、開發或下載 Worker、管理 D1、部署與移除工作負載。
  適用於查詢指令旗標、用 aigo up 建置 Container Service、設定 GitHub Actions 或 CI/CD、判讀部署結果與排解 CLI 錯誤。
---

# AI-GO v2 CLI 操作指南

## 選擇任務

只查做法時，直接讀對應指南。實際操作前先確認目標和寫入範圍。範例中的網域、專案、服務與連接埠要換成已確認的值。

| 任務 | 先讀 | 可用範例 |
| --- | --- | --- |
| 查指令、旗標、環境變數或恢復帳號 | [CLI 速查表](./references/command-reference.md) | `aigo help deploy` |
| 本機開發、型別、離線打包檢查、D1 與資料遷移 | [本機開發與資料](./references/local-development.md) | `aigo doctor -c wrangler.toml --json` |
| 下載、部署 Worker 或多 Worker 群組，調整 Secret 參照 | [Worker 部署](./references/worker-deployment.md) | [Worker CI 腳本](./examples/ci-worker-deploy.sh) |
| 用目錄、Git、映像、Compose 或 Blueprint 部署，管理路由與建置 | [Service 部署](./references/service-deployment.md) | `aigo git builds` |
| 設定 GitHub Actions、ServiceAccount 或排查 CI 失敗 | [CI/CD](./references/ci-cd.md) | [Service 工作流程](./examples/ci-service-up-deploy.yml) |
| 查日誌、連線、管理公網埠、帳務、市集或刪除工作負載 | [租戶維運](./references/operations.md) | `aigo logs` |
| 查詢 Catalog、在自管叢集套用範本或初始化管理員 | [Catalog 與自管控制面](./references/cluster-operations.md) | [範本部署腳本](./examples/catalog-template-rollout.sh) |

## 操作前檢查

1. 用 `aigo skills list --json` 確認清單只有 `aigo`。若不支援 `skills`，先查執行檔路徑，改用 v2 完整路徑。兩代 CLI 同名，不要只看版號就執行更新。`aigo skills show aigo` 可離線查閱租戶指南。
2. 遠端操作先核對身分和專案。Service 原始碼建置先查部署模式與建置鍵範圍。Free 不支援這類建置。`aigo up` 會重設建置設定，可能擴大可讀取的鍵名範圍。
3. 只要預覽時，先讀現況。需要精確差異、警告和風險時，使用控制面的 `POST /api/v1/projects/{project}/plan`，停在套用前。`aigo deploy --dry-run` 僅能在本機匯出 Worker 的 Docker 建置目錄，可能執行建置腳本。
4. 先說明目標、變更、警告與風險，取得明確同意再寫入。部署、重建、變更路由、修改費用上限和安裝付費項目可能立即生效。CI 只在已核准的部署工作執行。
5. 密碼、驗證碼、重設連結和 Passkey 由本人處理。不索取或輸出權杖、Secret 明文或 `.dev.vars`。`aigo deploy --secret` 只傳專案中已存在的鍵名。

## 確認控制面與身分

純本機操作可略過。每個終端機和 CI 工作都要指定已確認的控制面網址，避免連到舊目標或預設的 `http://127.0.0.1:8080`。`--api-url` 僅影響當次呼叫。PowerShell 用 `$env:AIGO_API_URL = 'https://team.example.com'` 取代 `export`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo auth whoami
```

- 核對 `tenant_id`、`principal_id` 和 `roles`。不符或收到 403 就停止並確認權限。尚未登入時，由本人在同一終端機登入，再執行 `aigo auth whoami`。
  ```sh
  aigo login --passkey --email dev@example.com
  ```
  本人在主控台輸入終端機顯示的驗證碼，核對租戶和信箱再核准。Windows 請自行開啟顯示的網址，其他平台可加 `--no-browser`。若使用密碼，改執行 `aigo login --email dev@example.com`。
- 執行 `aigo projects list --json`，用 `id` 填入 `--project`。若有多個可能的目標，列出選項讓使用者確認。
- 線上託管不需 kubeconfig。無預設叢集連線時可用 `aigo doctor --output json` 診斷控制面，略過叢集檢查屬正常。有其他叢集設定時避免誤連。自管環境需要檢查叢集時，才指定已確認的 `aigo doctor --context prod --output json`。
- 下載 Worker、開啟內部通道、開關公網埠、設定費用上限和揭露機密需 AAL3。由本人執行 `aigo auth step-up`，或在支援的命令加 `--step-up`。

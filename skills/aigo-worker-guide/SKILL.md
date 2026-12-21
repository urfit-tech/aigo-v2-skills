---
name: aigo-worker-guide
description: >-
  在 AI-GO v2 開發或除錯 Worker。用於編寫 wrangler.toml 或 wrangler.jsonc、
  串接 KV、D1、PostgreSQL、R2 和 Workers AI，處理靜態資產、排程、佇列及執行環境問題。
---

# 開發與除錯 AI-GO Worker

先確認要查功能、在本機驗證，還是操作已部署的 Worker。從下表選擇需要的指南。只問用法時不需登入。

| 任務 | 指南 |
| --- | --- |
| 評估執行限制、可用功能、相容性或不支援的設定 | [功能與限制](./references/capabilities.md) |
| 建立設定檔、產生型別、測試、匯出或部署 | [開發與部署](./references/development.md) |
| 查各綁定的設定、API、配額與錯誤處理 | [Bindings 速查](./references/bindings-reference.md) |
| 查環境變數優先序、模組打包、檔案系統、多 Worker 路由、資料搬移與沙箱 | [執行環境與 Wrangler](./references/runtime-and-wrangler.md) |
| 設定 `env.AI.run`、模型別名與 Gateway 授權，診斷摘要未寫入 | [Workers AI](./references/workers-ai.md) |

## 選擇可執行範例

將整個範例複製到獨立工作目錄，先檢查設定和建置腳本。不要在技能安裝目錄執行建置或寫入資料。

- [D1 與佇列摘要](./examples/fullstack-d1-queues/src/index.ts)使用[排程與 AI 綁定](./examples/fullstack-d1-queues/wrangler.toml)。先讀 [Workers AI 前提與驗收](./references/workers-ai.md)，再測試新增與重送。
- [Durable Object 即時房間](./examples/durable-object-realtime/src/index.ts)搭配[設定檔](./examples/durable-object-realtime/wrangler.toml)，示範 SQLite、直接 RPC、休眠 WebSocket、Alarm 與房間複製。

## 連線到平台前

先用 `aigo skills list --json` 確認 v2 CLI 只列出 `aigo`。正式部署前換成已確認的控制面網址。部署與查日誌沿用同一個 shell，換 shell 時重新執行以下兩行。PowerShell 請將下方的 `export` 改為 `$env:AIGO_API_URL = 'https://team.example.com'`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo auth whoami
```

核對 `tenant_id`、`principal_id` 和 `roles`，不符就停止。用 `aigo projects list --json` 查詢可見專案，將確認過的 `id` 填入 `--project`。確認公開網域、是否啟用 `--access-gated` 和專案已存在的 Secret 鍵名。說明打包結果與部署影響，取得明確同意後才執行。

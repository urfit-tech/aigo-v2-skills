---
name: aigo-custom-app-migration
description: >-
  盤點或搬遷舊版 AI-GO Custom App（Builder App）至 v2 Worker。
  適用於 React SPA、Python Actions execute(ctx)、資料表授權、檔案、登入與排程的原生改寫或 Pyodide 相容層遷移。
---

# 搬遷舊版 Custom App

先從程式碼辨識應用類型，再決定是否適用這份指南。

| 舊平台模型 | 舊版繁中 UI 名稱 | 原始碼特徵 | `aigo-rs` 目標工作負載 |
| --- | --- | --- | --- |
| **`CustomApp`** | Builder App（早期亦稱 Custom App） | `src/main.tsx`（或 `App.tsx`）React SPA + `actions/*.py`（`def execute(ctx):`）+ `actions/manifest.json` + 資料表參照 `refs` | **Worker**（依本技能流程執行） |
| **`HostedApp`** | 自訂 App | 用 Dockerfile 或其他建置工具產生的獨立容器服務 | 通常使用 Container Service。若呼叫 `/api/v1/open/*`，另對接資料 API。停在選型，不套用 Builder App 遷移步驟。 |

## 依階段選擇指南

| 階段 | 先讀 |
| --- | --- |
| 盤點匯出目錄、缺少的依賴，選擇原生改寫或相容層 | [評估與停止條件](./references/assessment.md) |
| 查舊版 Python `ctx.*`、前端 `/api/v1/*`、資料型別和 Cron 換算 | [方法與路由對照表](./references/ctx-and-routes-mapping.md) |
| 處理 SPA 深層網址、靜態資產、內部與外部帳號 | [前端與存取控制](./references/frontend-and-access.md) |
| 搬移資料表、欄位權限、檔案、排程、Secret、外部 HTTP 與 AI | [資料與背景工作](./references/data-and-jobs.md) |
| 建置 Pyodide、驗證兩種策略、準備切換 | [驗證與上線](./references/verification.md) |

只要求盤點時，交付清單、建議策略和待決事項後停止。遇到 `ctx.erp`、`ctx.approval`、`ctx.knowledge`、`ctx.messaging` 或 `ctx.mcp` 時，先列出影響並確認替代方案，再改寫相依功能。不得模擬成功。

## 連線到平台前

本機檢查不需登入。確認 `aigo skills list --json` 只列出 `aigo`。換成已確認的控制面網址，部署與查日誌沿用同一個終端機。PowerShell 使用 `$env:AIGO_API_URL = 'https://team.example.com'` 取代 `export`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo auth whoami
```

核對 `tenant_id`、`principal_id`、`roles` 和目標專案，不符就停止。確認網域和所有 `--secret` 鍵名已在目標專案建立。分別說明資料寫入、切換路由和停用舊排程的影響，取得相應同意後才執行。

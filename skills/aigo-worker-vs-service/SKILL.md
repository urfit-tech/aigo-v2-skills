---
name: aigo-worker-vs-service
description: >-
  為 AI-GO v2 選擇 Worker、Container Service、受管資料庫、Catalog 範本或混合 Blueprint。
  適用於評估前後端架構、既有應用搬遷，或決定瀏覽器和桌面自動化該用自己的電腦、Box 還是 App。
---

# 選擇 AI-GO 的執行環境

只問架構時，依已知條件提供選擇與待確認項目，不必登入或部署。

## 先拆解需求

1. 先分開列出前端、API、運算、資料庫、檔案、排程及需要真人操作的部分。每個元件分別判斷，最後檢查組合。
2. 確認租戶方案、執行環境、原生套件、對外協定、儲存及登入需求。缺少方案資訊時，列出各方案可行的選擇，不假設都能使用。
3. 回報每個元件的建議、理由、限制、元件間連線和要驗證的行為。只規劃時停止於此。

| 情境 | 先讀 |
| --- | --- |
| 自動操作瀏覽器、共用桌面、個人電腦、Box 或定期呼叫 API | [自動化環境](./references/automation.md) |
| 比較語言、原生套件、Node、Worker 資源與探針、節點偏好、公開埠或遷移選項 | [工作負載選型](./references/workload-selection.md) |
| 組合多個元件或評估 `aigo.toml` | [混合架構與 Blueprint](./references/hybrid-blueprint.md) · [完整範例](./examples/hybrid-project-blueprint/aigo.toml) |

例如 React SPA、pandas 和 PostgreSQL 可放在同一專案。以 Worker 提供前端和 API，將 pandas 放在內網 Container Service，資料存入受管 PostgreSQL。這套組合需要能建立受管 PostgreSQL 的自架或 Dedicated 環境。Free 無法新建該資料庫或從原始碼建置 Service。先確認方案、容器映像來源和內網連線。

## 需要讀取既有專案時

先用 `aigo skills list --json` 確認是只列出 `aigo` 的 v2 CLI。在每個終端機換成已確認的網址。PowerShell 用 `$env:AIGO_API_URL = 'https://team.example.com'` 取代 `export`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo auth whoami
```

核對 `tenant_id`、`principal_id`、`roles` 和專案 ID，不符即停止。匯出現況為唯讀，保護輸出中的敏感設定。部署、分享電腦和啟用付費資源前，先說明影響並取得明確同意。

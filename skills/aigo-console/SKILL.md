---
name: aigo-console
description: 使用 AI-GO v2 主控台管理帳號、調整專案與工作負載、判讀部署收據、排查未就緒、設定資料庫備份、AI Gateway、Dedicated 網域或 Bot 電腦與 Box 時使用。適合需要確認變更影響、預覽或復原步驟的租戶操作。
---

# AI-GO 主控台操作守則

只問用法或已提供收據時，直接依下表判讀。操作線上環境前，先核對主控台網址、租戶、身分和目標資源。使用專案 ID 和工作負載原名定位，顯示名稱只用來協助辨識。

## 依任務選擇指南

| 要處理的問題 | 先讀這份指南 |
| --- | --- |
| Passkey 升階、IAP 登入、忘記密碼、搬遷成員首次設定 | [帳號與權限](./references/accounts.md) |
| 建立 Service 或排程、從資料夾或 Git 建置、升級範本、匯入 Compose、設定對外連線限制、改名或刪除 | [專案與工作負載](./references/workloads.md) |
| 從主控台預覽或更新 Worker 的 Secret 參照、檢查部署包與寄信設定 | [Worker 部署](./references/workers.md) |
| 區分 Blueprint 預覽與套用、部署後未上線、節點偏好、探針、監控或終端機 | [部署狀態與診斷](./references/diagnostics.md) |
| 連接資料服務、備份部分套用、還原、查詢逾時 | [資料服務與備份](./references/data-services.md) |
| 確認方案與授權、設定模型別名和額度、查生成工作與推論逾時 | [專案 AI Gateway](./references/ai-gateway.md) |
| Dedicated 版本更新、網域、TLS 憑證與公開路由認證 | [專屬叢集與路由](./references/dedicated.md) |
| 註冊、重連或分享 Bot 電腦，建立或暫停 Box | [電腦與 Box](./references/computers.md) |

## 預覽、套用與確認

1. 先讀取現況。變更前列出目標、差異、警告和影響，特別指出停機、資料保留、費用與權限變動。使用者只要求預覽時，停在預覽。未取得明確同意前，勿套用、重啟、送出付費請求或分享存取權。
2. 由本人在自己的裝置完成登入與 Passkey 驗證。只核對 Secret 鍵名，不索取密碼、權杖、驗證碼或重設連結。分享「技術詳細資訊」前遮蔽敏感內容。
3. 套用後核對收據、實際資源與服務狀態。遇到 HTTP 409、部分套用或結果不明，先查清已完成的步驟，重新規劃剩餘差異。回報已確認的結果、仍待確認的項目與下一步。

## 需要 CLI 輔助查詢時

只使用主控台時可略過。執行 `aigo skills list --json`，v2 應只列出 `aigo`。若不符，先找出正確的執行檔。每個終端機都要換成已確認的 HTTPS 網址。PowerShell 用 `$env:AIGO_API_URL = 'https://team.example.com'` 取代 `export`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo auth whoami
```

核對 `tenant_id`、`principal_id` 和 `roles`。身分不符就停止，注意 `AIGO_TOKEN` 優先於已儲存的憑證。401 請本人在同一網址登入後再核對，403 先確認權限。需要找專案時用 `aigo projects list --json` 讀取 `id`。託管租戶無須提供 Kubernetes 連線設定。

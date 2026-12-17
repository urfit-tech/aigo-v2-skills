---
name: aigo-getting-started
description: >-
  帶第一次使用 AI-GO v2 或剛從舊版升級的人確認租戶、取得 CLI 並登入。
  手上只有主控台網址、電腦找不到 aigo、兩代 CLI 同名、登入失敗或不確定是託管還是自管時使用。
  已經能操作正確租戶時，直接處理原本的任務。
---

# 第一次連上 AI-GO v2

先弄清楚使用者想連上哪個租戶、接著要做什麼。只補缺少的步驟。登入成功不代表已同意部署。只做本機開發或查文件時，無須先登入。

## 確認租戶

使用者提供主控台的來源網址即可，例如 `https://team.example.com`。保留協定、主機與必要的連接埠，移除路徑、查詢參數和片段。不要索取邀請或重設連結。若已確認網址和部署模式，可直接核對 CLI。

不確定模式時，先核對網址，再做免登入的唯讀查詢。以下範例在同一個 shell 執行。Windows 先在 PowerShell 用 `wsl --status` 確認 WSL 可用，再進入 Linux 終端機。將範例網址換成確認過的值。

```sh
api_url='https://team.example.com'
curl -qsS -w '\nHTTP %{http_code}\n' "$api_url/api/v1/system/mode"
```

| 查詢結果 | 下一步 |
| --- | --- |
| HTTP 200，`mode` 為 `cloud_saas` 或 `managed_dedicated` | 線上託管。只需租戶網址和帳號，不詢問 kubeconfig、不安裝叢集。未登入時，託管專機也可能顯示 `cloud_saas`。 |
| HTTP 200，`mode` 為 `self_hosted` | 自管。一般專案操作仍走控制面，只有檢查叢集時才確認 Kubernetes context。 |
| 404、登入頁、其他模式或連線失敗 | 停下核對網址和部署版本。單憑 404 無法判定是舊版。確認仍是舊版才轉回舊版 Builder 流程。 |

若回應有 `password_recovery_enabled`，登入遇到問題時會用到。服務多個租戶時，逐一核對，各用自己的網址。

## 確認執行檔

在使用者實際工作的環境執行。第一行找不到執行檔時，直接查看[安裝方式](./references/install-cli.md)。

```sh
command -v aigo
aigo skills list --json
```

清單須同時包含 `aigo` 和 `aigo-install`。兩代都叫 `aigo`，單看版號無法辨別。若清單不符或不支援 `skills`，依上面的安裝方式分開兩代 CLI，不要直接覆蓋或更新。若選用獨立安裝路徑，後續每個 `aigo` 都換成該執行檔的完整路徑。

## 核對登入身分

先沿用既有登入。若跳過模式查詢，先將 `api_url` 設為已確認的來源網址。

```sh
aigo --api-url "$api_url" auth whoami
```

- 成功時，核對 `tenant_id`、`principal_id` 和 `roles`。租戶或身分不符就停止，請使用者確認，勿依主機名稱猜測。
- 缺少登入狀態或收到 401 時，由本人依[登入與帳號復原](./references/sign-in.md)操作，再執行上面的查詢。不要代收密碼、驗證碼、token 或重設連結。
- 403、連線或 TLS 錯誤要先釐清權限、網址或連線問題，避免反覆登入。

## 回到原本的任務

告知已確認的租戶、身分與下一步。剛升級時，先分辨是搬舊版 Custom App 還是部署新專案。兩代專案分目錄保存，各自使用自己的 `.aigo/`。

若已安裝對應技能，搬遷用 `aigo-custom-app-migration`，選型用 `aigo-worker-vs-service`，開發 Worker 用 `aigo-worker-guide`，部署和日誌用 `aigo-cli`。只有自架控制面才用 `aigo-install`。仍缺資料時，說明卡在哪一步及誰能協助。

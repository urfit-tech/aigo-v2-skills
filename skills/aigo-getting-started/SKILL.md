---
name: aigo-getting-started
description: 安裝 AI-GO v2 CLI、從舊版切換、首次登入租戶、排除登入錯誤，或查詢角色權限、讓成員只能改特定專案（取代舊版 App 協作者）時使用。
---

# 用 CLI 登入 AI-GO v2

本機開發和查指令不需登入。若還不知道要連哪個租戶，先問主控台網址。

## 確認網址與 CLI

在每個終端機設定主控台的 HTTPS 網址，只保留協定、主機和連接埠。依環境選一行，換掉範例網址。

```powershell
$env:AIGO_API_URL = 'https://team.example.com'
```

```sh
export AIGO_API_URL='https://team.example.com'
```

執行 `aigo skills list --json`，清單應只有 `aigo`。若找不到或結果不符，用 PowerShell 的 `Get-Command aigo -All` 或 shell 的 `command -v aigo` 查路徑。已有 v2 就沿用完整路徑，沒有才安裝（[Windows x64](./references/install-windows.md) · [macOS 或 Linux](./references/install-cli.md)）。

## 核對身分

使用本人帳號時，先在專用終端機清除可能覆蓋登入身分的環境變數。

- PowerShell 用 `Remove-Item Env:AIGO_TOKEN,Env:AIGO_PASSWORD -ErrorAction SilentlyContinue`。
- macOS 或 Linux 用 `unset AIGO_TOKEN AIGO_PASSWORD`。

```sh
aigo auth whoami
```

- `tenant_id`、`principal_id` 和 `roles` 都符合才繼續原任務。部署需另經同意。
- 收到 403 時先查權限，對照[角色與權限](./references/roles-and-permissions.md)。連線或 TLS 錯誤先查網址與憑證。

## 未登入或收到 401

請本人用自己的信箱取代 `dev@example.com`，選一種方式登入。

- 通行密鑰用 `aigo login --passkey --email dev@example.com`。核對主控台網址，輸入終端機顯示的驗證碼後核准。Windows 請自行開啟顯示的連結，其他平台可加 `--no-browser`。
- 密碼用 `aigo login --email dev@example.com`，依提示輸入。

登入後重跑 `aigo auth whoami`。失敗時參考[登入與帳號復原](./references/sign-in.md)。勿索取密碼、驗證碼、權杖或連結。

## 權限與協作者

v2 沒有逐 App 的協作者，權限由租戶層角色決定。要讓某人只能改特定專案、查內建角色能做什麼，或開 `/iam` 出現錯誤時，讀[角色與權限](./references/roles-and-permissions.md)。建立角色和改成員角色需要 `iam_admin` 或 `cluster_admin`，加上通行密鑰升階，由本人在主控台操作。

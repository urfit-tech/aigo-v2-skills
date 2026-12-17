---
name: aigo-getting-started
description: 安裝 AI-GO v2 CLI、從舊版切換、首次登入租戶或排除登入錯誤時使用。
---

# 用 CLI 登入 AI-GO v2

本機開發和查指令不需登入。若還不知道要連哪個租戶，先問主控台網址。

## 確認網址與 CLI

將範例換成主控台的 HTTPS 網址，只保留協定、主機和連接埠。在專用終端機執行（Windows 用 WSL），換終端機時重新設定。

```sh
export AIGO_API_URL='https://team.example.com'
aigo skills list --json
```

清單應只列出 `aigo`。找不到指令或結果不符時，用 `command -v aigo` 檢查路徑。已有 v2 就用完整路徑重試，後續沿用該路徑。沒有 v2 才[安裝 CLI](./references/install-cli.md)。

## 核對身分

使用本人帳號時，在同一終端機執行 `unset AIGO_TOKEN AIGO_PASSWORD`，避免沿用其他帳號的權杖或密碼。

```sh
aigo auth whoami
```

- `tenant_id`、`principal_id` 和 `roles` 都符合才繼續原任務。部署需另經同意。
- 收到 403 時先查權限。連線或 TLS 錯誤先查網址與憑證。

## 未登入或收到 401

請本人用自己的信箱取代 `dev@example.com`，選一種方式登入。

- 通行密鑰用 `aigo login --passkey --email dev@example.com`。核對主控台網址，輸入終端機顯示的驗證碼後核准。需手動開啟連結時加 `--no-browser`。
- 密碼用 `aigo login --email dev@example.com`，依提示輸入。

登入後重跑 `aigo auth whoami`。失敗時參考[登入與帳號復原](./references/sign-in.md)。勿索取密碼、驗證碼、權杖或連結。

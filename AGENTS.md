# 維護 AI-GO v2 技能

## 修改與驗證

- 每個 `skills/<name>/` 都能單獨安裝。把用途與觸發條件寫進 `SKILL.md` 的 `description`，在需要細節的步驟連到同目錄下的 `references/` 或 `examples/`。
- 新增或改名時，同步更新 [README](./README.md) 的選用表和 `.agents/skills/<name>` 到 `../../skills/<name>` 的相對符號連結。
- 指令與旗標以 v2 CLI 的 `help` 為準。修改操作流程時，另跑[對應情境](./tests/scenarios.md)，記錄實際選用的技能、執行的指令和停下來確認的位置。

在 repo 根目錄用 Bun 執行檢查，無須安裝套件。

```sh
bun test
bun scripts/check-cli.ts ../aigo-rs/target/debug/aigo
```

`bun test` 檢查外掛版本、技能中繼資料、連結、Blueprint、Worker 和 D1 佇列行為。CI 在 Linux 和 Windows 執行，Bash 部署腳本只在 Unix 上用模擬的 `aigo` 和 `kubectl` 測試。Linux CI 另在 Node.js 22 [建置並執行 Pyodide 範例](./skills/aigo-custom-app-migration/examples/compat-pyodide-bridge/README.md)。此 repo 使用 SHA-256 Git 物件，請使用[支援該格式的 checkout](https://github.com/actions/checkout/releases/tag/v6.0.3)。

第二個指令預設只檢查用戶端，省略路徑時使用 PATH 中的 `aigo`。授權維運人員可用 `bun scripts/check-cli.ts <aigo 路徑> <aigo-install 路徑>` 同時檢查兩者。每個執行檔應只列出自己的同名技能。檢查程式比對內嵌文件，並透過各自的 `help` 核對指令名稱及 shell 範例的旗標。它不執行範例，也不驗證參數組合或遠端行為。

改動 Worker API 或範例時，指定本機 v2 CLI 並備妥 Node.js 22.16 以上。以下測試在暫存目錄執行 `aigo dev`，透過回送位址驗證 Workflow 載入與房間資料複製。未提供 `AIGO_V2_CLI` 時略過這兩項。

```sh
AIGO_V2_CLI=../aigo-rs/target/debug/aigo bun test
```

## CLI 內嵌文件

`aigo` 和 `aigo-install` 只會把 `SKILL.md` 編進 CLI。保留單行英文 `description`、LF 換行及完整的離線步驟，不依賴其他檔案。

修改內嵌文件後，在對應執行檔的原始碼倉庫同步該技能副本並重新建置，再回到這裡重跑 `check-cli.ts`。用戶端在同層的 `aigo-rs` 執行 `./scripts/sync-cli-skills.sh` 和 `./scripts/sync-cli-skills.sh --check`。

## 更新版本

修改根目錄 `plugin.json` 的 `version`，在 [CHANGELOG.md](./CHANGELOG.md) 頂端記錄使用者會看到的變更。執行 `bun scripts/sync-version.ts` 同步其他三份外掛設定，再執行 `bun test`。

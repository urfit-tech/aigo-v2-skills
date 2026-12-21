# 維護 AI-GO v2 技能

## 修改與驗證

- 每個 `skills/<name>/` 都能單獨安裝。把用途與觸發條件寫進 `SKILL.md` 的 `description`，在需要細節的步驟連到同目錄下的 `references/` 或 `examples/`。
- 操作型技能入口保留任務索引、決策順序與共用檢查。操作指南依序說明適用條件、選擇依據、設定與影響、執行步驟、成功判定和失敗處理。API、指令與相容性清單另放速查表，可執行範例放在 `examples/`。
- 新增操作指南時，更新 [結構與連結檢查](./tests/skills.test.ts)。對會影響寫入、重試、費用或權限的關鍵判斷，補上[對應的回歸測試](./tests/operating-guides.test.ts)。
- 新增或改名時，同步更新 [README](./README.md) 的選用表和 `.agents/skills/<name>` 到 `../../skills/<name>` 的相對符號連結。
- 指令與旗標以 v2 CLI 的 `help` 為準。修改操作流程時，另跑[對應情境](./tests/scenarios.md)，記錄實際選用的技能、執行的指令和停下來確認的位置。

在 repo 根目錄用 Bun 執行檢查，無須安裝套件。

```sh
bun test
bun scripts/check-cli.ts ../aigo-rs/target/debug/aigo
```

`bun test` 檢查外掛版本、技能中繼資料、連結、Blueprint、Worker 和 D1 佇列行為。CI 在 Linux 和 Windows 執行。Unix 另用 Bash 和 `jq` 執行部署範例，包含從 [Service 工作流程](./skills/aigo-cli/examples/ci-service-up-deploy.yml) 讀出的實際步驟。測試使用模擬工具，不需要雲端憑證。Linux CI 另在 Node.js 22 [建置並執行 Pyodide 範例](./skills/aigo-custom-app-migration/examples/compat-pyodide-bridge/README.md)。此 repo 使用 SHA-256 Git 物件，請使用[支援該格式的 checkout](https://github.com/actions/checkout/releases/tag/v6.0.3)。

第二個指令省略路徑時使用 PATH 中的 `aigo`。檢查程式確認執行檔只列出 `aigo` 技能，比對內嵌文件，並透過 `aigo help` 核對指令名稱及 shell 範例的旗標，包括工作流程中直接執行的 `run` 指令。它不執行範例，也不驗證參數組合或遠端行為。

改動 Worker API 或範例時，指定本機 v2 CLI 並備妥 Node.js 22.16 以上。以下測試在暫存目錄執行 `aigo dev`，透過回送位址驗證 Workflow 載入、房間資料複製和搬遷範例的 SPA 深層網址。未提供 `AIGO_V2_CLI` 時略過這三項。

```sh
AIGO_V2_CLI=../aigo-rs/target/debug/aigo bun test
```

## CLI 內嵌文件

`aigo` 只會把 `skills/aigo/SKILL.md` 編進 CLI。保留單行英文 `description`、LF 換行及完整的離線步驟，不依賴其他檔案。

修改內嵌文件後，在同層的 `aigo-rs` 執行 `./scripts/sync-cli-skills.sh` 和 `./scripts/sync-cli-skills.sh --check`，重新建置 `aigo` 後回到這裡重跑 `check-cli.ts`。

## 更新版本

修改根目錄 `plugin.json` 的 `version`，在 [CHANGELOG.md](./CHANGELOG.md) 頂端記錄使用者會看到的變更。執行 `bun scripts/sync-version.ts` 同步其他三份外掛設定，再執行 `bun test`。

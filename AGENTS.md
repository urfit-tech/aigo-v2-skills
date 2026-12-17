# 維護者說明

本 repo 是 AI GO v2（`aigo-rs`）的技能庫。給使用者的安裝與使用方式在 `README.md`，
本檔寫給改技能的人與 agent。

## 原則

- 只寫 AI GO v2。舊版 AI GO 的名詞、端點、流程只能出現在 `aigo-custom-app-migration`；
  `aigo-getting-started` 例外，但只限於分辨兩代（租戶網址是哪一代、電腦上的 `aigo` 是哪一代）所需的最少內容。
- 技能裡寫的每個指令、旗標、行為都要能對照 AI GO v2 原始碼或 CLI 輸出驗證。
  對不上的不要寫；原始碼與文件不一致時以原始碼為準，並在 `CHANGELOG.md` 記下來。
- 每個技能可以被單獨安裝，所以技能目錄以外的檔案不能當成一定存在。
  需要跨技能共用的內容走 `scripts/sync_shared.py`，不要手動複製。

## 目錄

| 路徑 | 內容 | 能不能手改 |
| --- | --- | --- |
| `VERSION` | 版本號的唯一來源 | 可以 |
| `CHANGELOG.md` | 每版的變更與驗證紀錄 | 可以 |
| `compat.json` | 技能需要的最低 CLI 版本、哪些技能內嵌在 CLI | 可以 |
| `shared/skills.json` | 技能清單與入口分流說明 | 可以 |
| `REFERENCE-INDEX.md` | 每份文件的用途與載入時機 | 可以 |
| `CONTEXT.md` | 術語表 | 可以 |
| `skills/<name>/SKILL.md` | 技能本文 | 共用區塊與 `metadata.version` 以外可以 |
| `skills/<name>/VERSION`、`compat.json`、`scripts/check_update.py` | 從根目錄複製 | 不行，由 `sync_shared.py` 產生 |
| `plugin.json`、`.claude-plugin/`、`.codex-plugin/`、`.agents/plugins/` | manifest | `version` 欄位由 `sync_shared.py` 產生 |
| `scripts/` | 檢查與同步工具，只用 Python 標準函式庫 | 可以 |
| `tests/` | 工具的單元測試 | 可以 |
| `evals/` | 行為回歸情境 | 可以 |

## 改版流程

1. 開功能分支。
2. 改技能內容。會改變 agent 行為的修改，先加或改 `evals/scenarios/` 的情境。
3. 改 `VERSION`：修錯字與補充說明加修訂號，新增規則或技能加次版號。
4. 在 `CHANGELOG.md` 最上面加一段，寫驗證了什麼、還沒驗證什麼。
5. `python scripts/sync_shared.py`
6. `python scripts/check_docs.py` 與 `python -m unittest discover -s tests`
7. 本機有 AI GO v2 原始碼時：`python scripts/check_cli_refs.py --aigo-src <路徑>`
8. 行為有變的修改照 `evals/README.md` 跑新舊版對照。
9. 開 PR，squash merge 到 main。使用者的更新檢查比對的是 main 的 `VERSION`。

## 新增技能

1. 建 `skills/<name>/SKILL.md`，frontmatter 的 `name` 等於目錄名。
2. 在 `shared/skills.json` 加一筆，中英文的分流說明都要寫。
3. 在 `README.md` 的技能表與 `REFERENCE-INDEX.md` 各加一列。
4. 加 `.agents/skills/<name>` 的符號連結，內容是 `../../skills/<name>`。
   Windows 上 git 預設不建立符號連結，改用：

   ```sh
   printf '../../skills/<name>' > .agents/skills/<name>
   git update-index --add --cacheinfo 120000,$(git hash-object -w .agents/skills/<name>),.agents/skills/<name>
   ```

5. 接著做改版流程的第 5 步到第 9 步。

## CLI 內嵌的兩個技能

`aigo` 與 `aigo-install` 會被編進 `aigo` CLI（AI GO v2 repo 的 `crates/aigo-cli/assets/skills/`），
內容必須逐位元組相同。這兩份 `SKILL.md` 只要有變動（包含改版時 `metadata.version` 與共用區塊的變動），
都要到 AI GO v2 的 repo 跑 `./scripts/sync-cli-skills.sh` 並一起發布。

這也是平台要求版本的來源：CLI 內嵌的 `metadata.version` 就是該 CLI 版本要求的最低技能版本，
`scripts/check_update.py` 會讀它。兩個 repo 的資料夾要放在同一層，且本 repo 的資料夾名稱要是
`aigo-v2-skills`，`sync-cli-skills.sh` 才找得到。

## repo 是 SHA-256 物件格式

`git rev-parse --show-object-format` 回 `sha256`。會受影響的地方：

- `actions/checkout@v4` 以 SHA-1 初始化再抓取，對本 repo 會失敗（`mismatched algorithms: client sha1; server sha256`）。
  新增 workflow 時照 `.github/workflows/checks.yml` 的做法自己抓：`git init --object-format=sha256` 之後 `git fetch` 指定的 ref。
- commit 與 tree 的雜湊是 64 個字元。寫腳本或文件時不要假設 40 個字元。
- 其他只支援 SHA-1 的工具（部分 git 用戶端、mirror、第三方服務）可能不相容，還沒有逐一盤點；接新工具前先試。
  已知可用：GitHub 的 PR 與 squash merge、`gh`、`npx skills add`、本 repo 的更新檢查（走壓縮檔，不靠 git）。

## 問題回報

疑似平台缺陷與文件缺口都走 `aigo-issue-report`，不在本 repo 開 issue。
本 repo 的 issue 只收技能庫本身的結構問題。

回報系統與舊版 AI GO 共用，所以 `[AI GO v2]` 的標記不能拿掉；
`tests/test_report_issue.py` 有測這一點。測試只打本機的假伺服器，不要對正式的回報系統跑測試。

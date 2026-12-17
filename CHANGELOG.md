# 變更紀錄

每個版本一段，最新的在最上面。寫改了什麼、依據是什麼、實際驗證了什麼、還沒驗證什麼。
版本號以根目錄 `VERSION` 為準，改版流程見 `AGENTS.md`。

## 0.2.0

補上技能庫的維護架構。六個既有技能的操作內容沒有改，只加了版本標記與共用區塊。
架構參考舊版 AI GO 的 builder skill，內容全部依 AI GO v2 重寫，沒有沿用舊版的功能說明。

- 版本來源：根目錄 `VERSION` 是唯一來源。`scripts/sync_shared.py` 把它寫進四個 manifest、
  每個技能目錄的 `VERSION`，以及每份 `SKILL.md` frontmatter 的 `metadata.version`。
- 變更紀錄：本檔。
- 更新檢查：`scripts/check_update.py`，只用標準函式庫，離線時不擋。已是最新版就沒有輸出；
  連不到 GitHub、完全沒有檢查到時印一行，讓 agent 分得出「不用更新」與「沒有檢查到」。
  單獨安裝的技能從 main 鏡像覆蓋；git clone 只在工作區乾淨且在 main 時 `git pull --ff-only`；
  整包安裝只提示。狀態檔在 `~/.aigo-v2-skills/`，與舊版 builder skill 的 `~/.aigo/` 分開。
  公開網址抓不到時改用 `gh api`。`resources/hooks/` 有 SessionStart hook 範本。
- 平台要求的版本：`SKILL.md` 帶 `metadata.version` 之後，CLI 內嵌的 `aigo`、`aigo-install`
  就帶著建置當時的技能版本。更新檢查讀 `aigo skills show aigo`，本機技能低於它就要求更新。
  `compat.json` 另外宣告技能需要的最低 CLI 版本。
- 文件結構檢查：`scripts/check_docs.py`，CI 在 ubuntu 與 windows 都跑。
- 行為回歸：`evals/` 六個情境與 `scripts/setup_eval.py`。
- 術語表：`CONTEXT.md` 只有骨架，目前沒有登記術語。
- 載入契約：`REFERENCE-INDEX.md`，列出每份文件的用途與載入時機，由文件結構檢查比對。
- 入口分流：`shared/skills.json` 是唯一來源，產生每份 `SKILL.md` 開頭的共用區塊。
- 問題回報：新技能 `aigo-issue-report`。端點與流程沿用舊版 builder skill 的回報系統，
  標題與內文都標 `[AI GO v2]`。回報帳號改由本機隨機秘密衍生，不讀取 AI GO 的 token。
  `site_key` 與舊版看板一樣是租戶代稱（`urfit`、`mogroup`），從 `aigo auth whoami` 的 `tenant_id` 取得：
  AI GO v2 的租戶 ID 就是租戶子網域的第一段（`aigo-model/src/hostnames.rs`）。取不到時拒收並請 agent 問使用者，
  用過一次的值存在本機。
- 授權與維護者文件：`LICENSE`（MIT）、`AGENTS.md`。
- `aigo-worker-guide` 兩份超過 100 行的 reference 加了目錄。
- 新增 `scripts/check_cli_refs.py`：對照 AI GO v2 原始碼檢查技能裡寫的 `aigo` 指令。

合併前依 issue 16 補的部分（2026-12-17）：

- 更新檢查與問題回報兩支腳本的訊息，每一則都說明現在的狀態、能不能先繼續、接下來做什麼。
  回報腳本在送出失敗時明講「回報沒有送出」；請求已送出但沒有收到回應時，改說「不確定有沒有建立」並請先查清單。
  憑證驗不過又沒有 curl 時，不再顯示原始的憑證錯誤。訊息裡的「BDD 骨架」「開單前查卡」改成白話。
- 各技能開頭的共用區塊補一句：腳本印出其他訊息時照訊息寫的做。
- `aigo-cli` 的指令對照表補上 `aigo update`（更新檢查會請使用者執行它），本文不再寫死頂層子命令的數量。
  `aigo agent`、`aigo vault` 還沒有列進對照表。
- 兩份 hook 範例的預設指令統一成 `python`，註解說明 macOS 與 Linux 改成 `python3`。
- 2026-12-17 驗證：`aigo update --help` 與 26 個頂層子命令，用自行編譯的 CLI 在正式環境的租戶上確認過；
  `check_cli_refs.py` 對 aigo-v2 `d3f784e` 通過。與主線 `32c175f` 試併後，測試與文件檢查都通過。

驗證（2026-12-14，本機 Windows、Python 3.14）：

- `python scripts/check_docs.py` 通過；`python -m unittest discover -s tests` 通過。
- `python scripts/check_cli_refs.py --aigo-src "../AI GO V2"`（aigo-v2 `de8999e`）：
  技能文件裡的 `aigo` 指令都對得上 `cli.rs` 的定義。
- 更新檢查：repo 公開後，用一份改成 0.1.0 的單獨安裝對公開網址實跑，更新到 0.2.0，
  多出來的檔案被刪除，結果與來源目錄一致。
- 問題回報：對正式的回報系統實跑 `submit`、`list`、`show`，建立兩張測試卡。
  第一張（`e0e47a27`）的 `site_key` 是當時的固定值 `aigo-v2`，之後改成租戶代稱；
  第二張（`25c39846`）用 `urfit` 送出，被接受。
- Windows 的 Python 3.14 驗不過回報系統的憑證鏈（誤報過期，系統的 curl 驗得過），
  所以 `report_issue.py` 在憑證驗證失敗時改用系統的 curl 重送，仍然驗證憑證。

還沒驗證：

- 回報的截圖上傳（`--image`）與限流（HTTP 429）沒有對正式的回報系統測過。
- 本機沒有安裝 `aigo`，「讀 CLI 內嵌版本」與「最低 CLI 版本」兩段只用假的 `aigo` 測過。
- 六個 eval 情境都還沒有實際跑過，`baseline` 是空的。
- `aigo` 與 `aigo-install` 的 `SKILL.md` 改了，AI GO v2 repo 的內嵌副本要重跑
  `scripts/sync-cli-skills.sh` 才會一致；在那之前該 repo 的 `--check` 會不通過。

## 0.1.0

初版：`aigo`、`aigo-install`、`aigo-cli`、`aigo-worker-guide`、`aigo-worker-vs-service`、
`aigo-custom-app-migration` 六個技能與 plugin manifest。

# 變更紀錄

每個版本一段，最新的在最上面。寫改了什麼、依據是什麼、實際驗證了什麼、還沒驗證什麼。
版本號以根目錄 `VERSION` 為準，改版流程見 `AGENTS.md`。

## 0.4.0

把幾張 issue 裡已經能用實測或原始碼確認的部分落進技能。沒有確認過的不收，各張還缺什麼寫在該 issue。

- 新增 `skills/aigo-cli/references/errors-and-next-steps.md`（issue 14、15 的一部分）：
  「看到什麼訊息，下一步做什麼」對照表，加上四條處理與說明的通則。
  **只收 2026-12-17 實際重現過的訊息**；issue 14 的初稿裡沒有重現的各列沒有收，改成第 7 節的通則式說明。
  初稿與實際不同、已照實際修正的地方：沒登入與 token 無效是兩種不同的 401 文字；
  `aigo types` 找不到設定檔時只顯示系統的原始錯誤；下載 CLI 失敗的原因是下載檔沒有公開，不是網路。
  「登入過多個部署」那一列在測試用的 CLI 上不會出現，沒有收。
- 受管 PostgreSQL 的查詢結果上限寫進 Bindings 參考第 3 節、Worker 指引的 Binding 對照表與 Custom App 遷移指引（issue 19）：
  單次查詢最多 10,000 列、8 MiB，超過整個查詢失敗，附兩則錯誤訊息的原文。
- `aigo-cli` 第 4.1 節補上部署 Worker 實測到的行為：沒給 `--route-host` 就沒有對外網址；內容沒變時再部署是零變更；
  改了程式再部署會印 `restart needed` 的警告但新版會自動上線；CLI 沒有刪除工作負載與列出專案名稱的指令。
  第 2 節的範例把線上託管與自管的 `aigo doctor` 分開寫。
- `aigo-getting-started`：Node.js 的說明改成實測結果；WSL 的專案不要放 `/tmp`。
- `AGENTS.md` 加「repo 是 SHA-256 物件格式」一節（issue 11）。
- `README.md` 加 Windows 的 clone 說明（issue 1 的一部分）：預設 clone 讀不到技能，改用 `npx skills add --copy` 或 `core.symlinks=true`。

驗證（2026-12-17）：

- 錯誤對照表第 1 到 6 節的每一列（標明「依原始碼」的那一列除外），都用 CLI 0.1.0 在正式環境的線上託管租戶或本機實際重現，
  訊息文字照實際輸出抄錄。重現時只用唯讀或本機的指令。
- issue 19：上限與兩則訊息對照 aigo-v2 `d3f784e` 的 `postgres_bindings.rs`（`MAX_PG_PROXY_RESULT_ROWS`、`MAX_PG_PROXY_RESULT_BYTES`）；
  實際觸發的紀錄是 issue 裡 2026-12-15 的測試，本版沒有重測。
- issue 11：`git rev-parse --show-object-format` 回 `sha256`。
- issue 1：在 Windows 重現（`core.symlinks=false` 時 `.agents/skills/aigo` 是一行文字）；`git clone -c core.symlinks=true` 後連結正常。
- issue 5：四個 Worker 範例在 WSL（Ubuntu 24.04、Node.js 22.24.0）都通過 `aigo types`、`aigo doctor -c`（`bundle.status` 為 `ok`）
  與 `aigo dev`（兩秒內就緒，頁面與 API 有回應）。全端範例另外測了 D1 的 migration 與寫入讀回、`aigo deploy --dry-run` 的本機匯出。
  兩支範例腳本通過 `bash -n`。
- 部署：在正式環境租戶的沙盒專案部署一個沒有綁任何資源的 Worker，做了首次部署、原樣再部署、改程式再部署三種，
  用啟動時印出的版本標記確認新版自動上線；測完用變更計畫刪除，核對計畫只含該 Worker 的 4 個物件後才套用，租戶的資源數回到原值。
- 兩個不帶背景的 agent 對同樣三個錯誤輸出各作答一次，一個只有 0.3.0 的技能、一個有本版的對照表：
  沒有對照表的把「沒登入」猜成登入過期、說通行密鑰確認時瀏覽器會自動開啟；有對照表的兩題都照實際行為回答。
  它指出的三處（登入指令與本文不一致、確認流程怎麼把代碼交給使用者、本文的範例自己帶了 `--context`）已修正。
- `python -m unittest discover -s tests`、`scripts/check_docs.py`、`scripts/sync_shared.py --check` 通過；`scripts/check_cli_refs.py` 對 aigo-v2 `d3f784e` 通過。

還沒驗證：

- 範例裡沒有測到的部分：Pyodide 相容層實際執行 Python、受管 PostgreSQL 的綁定查詢、Durable Object 的 WebSocket、佇列消費端呼叫 AI。
  範例沒有自動檢查，之後 CLI 改版仍可能失效（issue 5 維持開啟）。
- 帶 `--route-host` 的部署、Container Service、Compose、Blueprint 的套用。
- 對照表第 7 節列的狀況：權限不足、方案與額度、部署失敗、5xx、打包錯誤、kubectl、自管安裝。
- 術語表與用詞統一（issue 15）沒有做：主控台的繁體中文介面同時出現「通行金鑰」與「通行密鑰」，
  Worker 顯示為「背景工作」，要先決定以哪個為準。技能目前一律寫「通行密鑰」與 Worker。

## 0.3.0

新增起手流程的技能 `aigo-getting-started`，並讓既有技能分得出線上託管與自管。
依據是 2026-12-16、12-17 在第一個正式環境的線上託管租戶上實際走過的結果，對應 issue 20 到 25。

- 新技能 `aigo-getting-started`（分流表第一列）：
  - 第 1 節用免登入的 `GET /api/v1/system/mode` 判定部署是不是 v2，以及是線上託管還是自管（issue 21）。
  - 第 2 節寫明作業系統：Windows 走 WSL，Intel 的 macOS 不支援；本機開發與部署 Worker 需要 Node.js 22.16 以上（issue 23）。
  - 第 3 節取得 CLI：先分辨電腦上有沒有舊版 AI GO 的同名工具；部署沒有提供、下載被拒時停下來（issue 20、22）。
  - 第 4 節帳號能用的登入方式：CLI 不能用通行密鑰登入；啟用帳號時同時勾選通行密鑰，密碼不會被設定；
    依帳號狀態分四種做法（issue 24）。
  - 第 5 節登入與核對；第 7 節給從舊版 AI GO 過來的人（issue 25）。
- `aigo`、`aigo-cli`：線上託管的租戶不問 kubeconfig，`aigo doctor` 不帶 `--context`（issue 21）。
- 更新檢查：電腦上的 `aigo` 不認得 `skills` 子命令時，回報「不是 AI GO v2 的 CLI」並指向新技能的第 3 節；
  這時不再比對 CLI 版本，免得請使用者對錯的工具執行 `aigo update`（issue 22）。
- 原則放寬一處：舊版 AI GO 的名詞可以出現在 `aigo-getting-started`，但只限分辨兩代所需的內容（`AGENTS.md`、`CONTEXT.md`）。
- 新增 eval 情境 `first-time-hosted`。

驗證（2026-12-17，正式環境的線上託管租戶，CLI 0.1.0 為自行編譯，執行環境是 WSL 的 Ubuntu 24.04）：

- 模式判定：共用雲、專機、自管三種回應各在一套部署上看過；舊版 AI GO 的網址回 404 `{"detail":"Not Found"}`。
  沒登入時專機回 `cloud_saas`，登入後 `aigo doctor` 與 `aigo billing status` 顯示 `managed_dedicated`。
- 取得 CLI：官方安裝指令在正式環境實跑，下載階段回 403；`/install` 與 `/cli/latest` 正常。
- 登入與核對：重新設定密碼後 `aigo login` 成功；`auth whoami` 回租戶、角色與 `aal` 1；
  沒登入時回 401、沒帶 `--api-url` 時回 `client error (Connect)`、沒有終端機也沒有密碼時的訊息都實際看過。
- `aigo doctor`：不帶 `--context` 時 3 項通過、6 項略過、1 則 kubectl 提醒；帶 `--context prod` 時在 Kubeconfig 失敗。
- 第 6 節列的七個唯讀指令都在正式環境執行成功。CLI 沒有列出專案名稱的指令。
- Node.js：`aigo types` 沒有 Node 也能跑；`aigo doctor -c wrangler.toml` 沒有 Node 時回文中引用的訊息。
- `python -m unittest discover -s tests`、`scripts/check_docs.py`、`scripts/sync_shared.py --check` 通過；
  `scripts/check_cli_refs.py` 對 aigo-v2 `d3f784e` 通過。

還沒驗證：

- 自管模式除了模式判定以外的任何步驟。
- 重設連結兌換時的各個選項、服務帳號 token：只依原始碼整理。
- 「認得 `hosted` 子命令的就是舊版的 CLI」依舊版文件，沒有用真的舊版執行檔試過。
- `aigo dev`、Worker 的部署與任何會寫入遠端的指令：測試的電腦沒有 Node.js，也沒有取得寫入的同意。
- 在 macOS 與原生 Linux 上的安裝。
- eval 情境 `first-time-hosted` 還沒跑過。
- `aigo` 的 `SKILL.md` 有改，AI GO v2 repo 的內嵌副本要重跑 `scripts/sync-cli-skills.sh` 才會一致。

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

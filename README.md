# aigo-v2-skills

面向 AI Coding Agents（Antigravity、Claude Code、Codex、Cursor 等）的 `aigo-rs` 專用技能庫，涵蓋舊版 AI-GO 應用搬遷、Worker 開發、工作負載選型與 `aigo` CLI 操作。

## 收錄技能

| Skill 名稱 | 路徑 | 用途與觸發時機 |
| --- | --- | --- |
| `aigo-getting-started` | [`skills/aigo-getting-started/SKILL.md`](./skills/aigo-getting-started/SKILL.md) | 第一次使用時的起手流程：確認部署與模式（線上託管或自管）、取得 CLI、確認帳號能用的登入方式、登入並核對租戶。從舊版 AI GO 升級過來也從這裡開始。 |
| `aigo` | [`skills/aigo/SKILL.md`](./skills/aigo/SKILL.md) | 用 CLI 和 kubectl 診斷叢集、部署服務、管理通道、匯出及套用 Catalog 範本。 |
| `aigo-install` | [`skills/aigo-install/SKILL.md`](./skills/aigo-install/SKILL.md) | 在 Linux 主機或既有 Kubernetes 叢集安裝 AI-GO，預覽安裝內容並驗證叢集。 |
| `aigo-custom-app-migration` | [`skills/aigo-custom-app-migration/SKILL.md`](./skills/aigo-custom-app-migration/SKILL.md) | 將舊版 AI-GO Custom App（Builder App：React SPA + Python Actions + Data Center / Custom Objects / Storage / Crons / Egress）遷移至 `aigo-rs` Worker，涵蓋原生重構與 Pyodide 相容層兩種路徑。 |
| `aigo-worker-guide` | [`skills/aigo-worker-guide/SKILL.md`](./skills/aigo-worker-guide/SKILL.md) | `aigo-rs` Worker 執行環境與完整功能清單：`wrangler.toml` / `wrangler.jsonc` 設定、KV / D1 / Managed PostgreSQL / R2 / Durable Objects / Queues / Workflows / Cron / Assets / Service RPC / AI / Sandbox 用法與限制。 |
| `aigo-worker-vs-service` | [`skills/aigo-worker-vs-service/SKILL.md`](./skills/aigo-worker-vs-service/SKILL.md) | 在 `aigo-rs` 中決定採用 Worker、Container Service、Catalog 範本或混合 Blueprint (`aigo.toml`) 架構的評估準則與對照表。 |
| `aigo-cli` | [`skills/aigo-cli/SKILL.md`](./skills/aigo-cli/SKILL.md) | 安全操作 `aigo` CLI 的完整流程：登入與 AAL3 驗證、本機 `dev` / `types` / `d1` / `migrate`、`deploy` / `up` 變更守則、日誌與通道診斷、Catalog 匯出與自架安裝。 |
| `aigo-issue-report` | [`skills/aigo-issue-report/SKILL.md`](./skills/aigo-issue-report/SKILL.md) | 把疑似平台缺陷或文件缺口回報給 AI GO 開發團隊：回報前自審、使用者同意後送出、追蹤回覆。 |

`aigo` 和 `aigo-install` 也是 CLI 離線說明的來源。要更新 CLI 內建的版本，請將兩個倉庫放在同一層，在 `aigo-rs` 執行 `./scripts/sync-cli-skills.sh`，再用 `aigo skills show aigo` 和 `aigo skills show aigo-install` 檢查新建置的執行檔。

## 安裝與掛載方式

### 1. `npx skills` 從 GitHub 安裝

```sh
npx skills add urfit-tech/aigo-v2-skills
```

### 2. 本機 Clone 後掛載至專案（`.agents/skills` 或 `.claude/skills`）

```sh
git clone https://github.com/urfit-tech/aigo-v2-skills.git
mkdir -p .agents/skills
ln -s /path/to/aigo-v2-skills/skills/* .agents/skills/
```

**Windows**：Git 預設不建立符號連結，直接 clone 之後 `.agents/skills/` 底下每一項會變成只有一行路徑的文字檔，agent 讀不到技能；
上面的 `ln -s` 也不能直接用。兩種做法擇一（2026-12-17 實測）：

- 用第 1 種方式安裝：`npx skills add urfit-tech/aigo-v2-skills --copy`。不經過符號連結，不受影響。
- clone 時開啟符號連結：`git clone -c core.symlinks=true https://github.com/urfit-tech/aigo-v2-skills.git`。
  這需要 Windows 的開發人員模式，或用系統管理員身分執行。

### 3. Antigravity 全域 Plugin 掛載

```sh
ln -s /path/to/aigo-v2-skills ~/.gemini/config/plugins/aigo-skills
```

## 保持更新

版本以根目錄 [`VERSION`](./VERSION) 為準，每版的變更在 [`CHANGELOG.md`](./CHANGELOG.md)。

每份 `SKILL.md` 開頭都會要 agent 先執行該技能目錄下的 `scripts/check_update.py`。腳本只用 Python 標準函式庫，
比對本機版本、GitHub main 的版本，以及本機 `aigo` CLI 內嵌的技能版本；已是最新版時沒有輸出；連不到 GitHub、沒有檢查到時只印一行。

| 安裝方式 | 有新版時 |
| --- | --- |
| 單獨複製的技能（`npx skills add`） | 從 main 鏡像覆蓋該技能目錄，本地修改會被取代 |
| 整個 repo 的 git clone | 工作區乾淨且在 main 時 `git pull --ff-only`；否則只提示 |
| 整包安裝但沒有 `.git`（plugin） | 只提示，用安裝它的工具更新 |

腳本直接讀 GitHub 的公開網址；公開網址抓不到時會改用 `gh api`。
要在技能載入前就完成更新，可以加 SessionStart hook，範本在 [`resources/hooks/`](./resources/hooks/)。

```sh
python scripts/check_update.py               # 檢查並同步；沒動作就沒輸出
python scripts/check_update.py --force       # 忽略 3 小時節流
python scripts/check_update.py --check-only  # 只報告不同步
```

## 問題回報

疑似平台缺陷與文件缺口用 `aigo-issue-report` 技能回報，會直接成為 AI GO 開發團隊看板上的一張卡，
標題與內文都標 `[AI GO v2]`。不要為平台問題在本 repo 開 issue。

## 維護

改技能的流程、目錄說明與檢查工具見 [`AGENTS.md`](./AGENTS.md)；
每份文件的用途與載入時機見 [`REFERENCE-INDEX.md`](./REFERENCE-INDEX.md)；
行為回歸的跑法見 [`evals/README.md`](./evals/README.md)。

## 目錄結構

```text
aigo-v2-skills/
├── VERSION                  版本號的唯一來源
├── CHANGELOG.md
├── AGENTS.md                維護者說明
├── CONTEXT.md               術語表
├── REFERENCE-INDEX.md       載入契約
├── compat.json              需要的最低 CLI 版本
├── plugin.json、.claude-plugin/、.codex-plugin/、.agents/
├── shared/skills.json       技能清單與入口分流
├── scripts/                 更新檢查、同步、文件檢查、eval 工作區
├── tests/
├── evals/
├── resources/hooks/         SessionStart hook 範本
└── skills/
    ├── aigo-getting-started/
    ├── aigo/
    ├── aigo-install/
    ├── aigo-cli/
    ├── aigo-worker-guide/
    ├── aigo-worker-vs-service/
    ├── aigo-custom-app-migration/
    └── aigo-issue-report/
```

每個技能目錄都有 `SKILL.md`、`VERSION`、`compat.json`、`scripts/check_update.py`，
部分另有 `references/` 與 `examples/`。

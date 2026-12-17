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

### 3. Antigravity 全域 Plugin 掛載

```sh
ln -s /path/to/aigo-v2-skills ~/.gemini/config/plugins/aigo-skills
```

## 目錄結構

```text
aigo-v2-skills/
├── plugin.json
├── .agents/
│   ├── plugins/
│   │   └── marketplace.json
│   └── skills/
│       ├── aigo-getting-started -> ../../skills/aigo-getting-started
│       ├── aigo -> ../../skills/aigo
│       ├── aigo-install -> ../../skills/aigo-install
│       ├── aigo-cli -> ../../skills/aigo-cli
│       ├── aigo-custom-app-migration -> ../../skills/aigo-custom-app-migration
│       ├── aigo-worker-guide -> ../../skills/aigo-worker-guide
│       └── aigo-worker-vs-service -> ../../skills/aigo-worker-vs-service
├── .claude-plugin/
│   └── plugin.json
├── .codex-plugin/
│   └── plugin.json
└── skills/
    ├── aigo-getting-started/
    │   └── SKILL.md
    ├── aigo/
    │   └── SKILL.md
    ├── aigo-install/
    │   └── SKILL.md
    ├── aigo-custom-app-migration/
    │   ├── SKILL.md
    │   ├── examples/
    │   │   ├── native-spa-pg/
    │   │   └── compat-pyodide-bridge/
    │   └── references/
    │       └── ctx-and-routes-mapping.md
    ├── aigo-worker-guide/
    │   ├── SKILL.md
    │   ├── examples/
    │   │   ├── fullstack-d1-queues/
    │   │   └── durable-object-realtime/
    │   └── references/
    │       ├── bindings-reference.md
    │       └── runtime-and-wrangler.md
    ├── aigo-worker-vs-service/
    │   ├── SKILL.md
    │   └── examples/
    │       └── hybrid-project-blueprint/
    │           └── aigo.toml
    └── aigo-cli/
        ├── SKILL.md
        ├── examples/
        │   ├── ci-worker-deploy.sh
        │   └── catalog-template-rollout.sh
        └── references/
            └── command-reference.md
```

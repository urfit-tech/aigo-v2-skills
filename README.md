# AI-GO v2 技能庫

讓 Claude Code、Codex、Cursor 和 Antigravity 等 AI 助手使用 AI-GO v2（`aigo-rs`）。每個技能可單獨安裝，相關範例和參考資料都放在同一個目錄。

## 選擇技能

| 想做的事 | 技能 | 可以這樣問 |
| --- | --- | --- |
| 安裝 CLI、第一次登入或從舊版升級 | [`aigo-getting-started`](./skills/aigo-getting-started/SKILL.md) | 我有租戶網址，怎麼在 Windows 上登入，又能保留舊版 CLI？ |
| 操作主控台、確認部署或處理部分套用 | [`aigo-console`](./skills/aigo-console/SKILL.md) | 主控台顯示 PostgreSQL 備份只套用了一部分，我該先查什麼？ |
| 選擇自動化與部署方式 | [`aigo-worker-vs-service`](./skills/aigo-worker-vs-service/SKILL.md) | 瀏覽器自動化適合用自己的電腦、Box 還是 App？React 前端、pandas 後端和 PostgreSQL 要怎麼部署？ |
| 開發或除錯 Worker | [`aigo-worker-guide`](./skills/aigo-worker-guide/SKILL.md) | 幫這個 Worker 加上 KV 快取，並在本機測試。 |
| 搬遷舊版 Custom App | [`aigo-custom-app-migration`](./skills/aigo-custom-app-migration/SKILL.md) | 先盤點這個 Builder App 的 Python Actions 和資料表，再評估怎麼搬。 |
| 查 CLI 用法、在本機開發或設定 CI/CD | [`aigo-cli`](./skills/aigo-cli/SKILL.md) | 怎麼檢查 Worker 打包結果？如何用 GitHub Actions 部署 Container Service？ |
| 維運租戶服務 | [`aigo`](./skills/aigo/SKILL.md) | 查服務狀態和最近的部署紀錄。 |

## 安裝與更新技能

在目標專案執行以下指令，依提示選擇技能和助手。

```sh
npx skills add urfit-tech/aigo-v2-skills -p
```

只安裝一個技能可加 `--skill aigo-worker-guide`。Windows 或無法建立符號連結的環境可加 `--copy`，直接複製技能目錄。

用 [Skills CLI](https://github.com/vercel-labs/skills/blob/main/docs/commands.md) 檢查這個來源的更新。若顯示 `has local changes`，先保存自己的修改。

```sh
npx skills check -p --source urfit-tech/aigo-v2-skills
```

確認要更新後，執行 `npx skills update -p --source urfit-tech/aigo-v2-skills`。全域安裝請將 `-p` 換成 `-g`。載入技能時不會自行連線檢查或改寫檔案。

### 從本機副本掛載

在 macOS 或 Linux 上，可從目標專案連結到本機副本。Claude Code 也可將下例的 `.agents/skills` 換成 `.claude/skills`。

```sh
git clone https://github.com/urfit-tech/aigo-v2-skills.git ../aigo-v2-skills
mkdir -p .agents/skills
ln -s "$PWD"/../aigo-v2-skills/skills/* .agents/skills/
```

Antigravity 全域外掛可用 `ln -s /path/to/aigo-v2-skills ~/.gemini/config/plugins/aigo-skills`。符號連結會跟著本機副本更新。透過外掛管理器安裝時，請用同一個管理器更新。

## 確認 AI-GO CLI

第一次連上租戶，請從[確認網址與登入身分](./skills/aigo-getting-started/SKILL.md)開始。線上託管的使用者只需連到現有控制面，無須準備 kubeconfig。

兩代執行檔都叫 `aigo`。執行 v2 指令前，先用 `aigo skills list --json` 確認清單只有 `aigo`。如果不支援 `skills`，請先確認執行檔路徑，改用 v2 的完整路徑。單看 `--version` 無法辨別兩代 CLI。

用 `aigo skills show aigo` 離線閱讀租戶操作指南。主控台操作守則 `aigo-console` 由本技能庫提供，可單獨安裝。在尚未初始化的自管控制面上，用 `aigo bootstrap` 建立首個租戶和管理員。

技能庫的版本與 CLI 版本各自管理。改版內容見[變更紀錄](./CHANGELOG.md)，驗證方式見[維護指南](./AGENTS.md)。

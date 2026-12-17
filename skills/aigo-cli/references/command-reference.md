# AI-GO v2 CLI 常用指令與環境變數

用 `aigo skills list --json` 確認執行檔支援 v2 的內嵌技能。用 `aigo help` 查本機可用的命令，或用 `aigo help deploy` 查看特定命令的旗標。

## 1. 全域選項與常用環境變數

| 旗標 | 環境變數 | 預設值／說明 |
| --- | --- | --- |
| `--api-url <URL>` | `AIGO_API_URL` | `http://127.0.0.1:8080`；目標控制面 API 位址 |
| `--token <TOKEN>` | `AIGO_TOKEN` | 覆寫本機儲存的 CLI Bearer Token / ServiceAccount Token |
| — | `AIGO_PASSWORD` | 供 `aigo login` 與 `aigo bootstrap` 非互動讀取密碼 |
| — | `AIGO_BOOTSTRAP_TOKEN` | 供 `aigo bootstrap` 或 `aigo ui` 使用之叢集初始化權杖 |
| `--kubeconfig <PATH>` | `KUBECONFIG` | 供 `aigo doctor`、`aigo ui` 指定 kubeconfig 路徑 |
| — | `AIGO_CATALOG_BUNDLE` | 供 `aigo templates`、`aigo components` 覆寫離線目錄包路徑 |
| — | `AIGO_BINDING_HOST_URL` | 供 `aigo d1 --remote`、`aigo migrate --remote` 指定遠端 binding host |
| — | `AIGO_CAPABILITY_TOKEN_FILE` / `AIGO_CAPABILITY_TOKEN` | 供 `--remote` 資料操作提供具該 Worker Binding 授權之短期權杖檔或字串 |

---

## 2. 頂層子命令速查總表

### 認證與初始化

| 命令 | 主要參數 | 性質 |
| --- | --- | --- |
| `aigo bootstrap` | `--email <E>` `--tenant-name <N>` `[--password <P>]` `[--tenant-id <ID>]` `[--display-name <D>]` `[--bootstrap-token <T>]` `[--save \| --no-save]` | **寫入**：在未初始化叢集建立首個租戶與 `iam_admin` |
| `aigo login` | `--email <E>` `[--password <P>]` `[--save \| --no-save]` | 登入控制面（`--save` 以 `0600` 儲存 session） |
| `aigo auth whoami` | 無 | **唯讀**：顯示目前登入身分與 session 狀態 |
| `aigo auth forgot-password` | `--email <E>` | 本人申請復原信。受理不保證寄達，未啟用信箱復原時請聯絡管理員。 |
| `aigo auth reset-password` | 無 | 本人在終端機依提示輸入驗證碼和新密碼，完成後重新登入。 |
| `aigo auth step-up` | `[--no-browser]` `[--timeout-secs 300]` | 在瀏覽器完成 AAL3 Passkey 硬體金鑰升階驗證 |

### Worker 開發、型別與資料管理

| 命令 | 主要參數 | 性質 |
| --- | --- | --- |
| `aigo types` | `[output=worker-configuration.d.ts]` `[-c wrangler.toml]` `[-e <ENV>]` `[--cwd .]` `[--env-file <PATH>]` `[--env-interface Env]` `[--strict-vars[=true\|false] \| --no-strict-vars]` `[--check[=true\|false]]` | 本機產生或檢核 (`--check`) TypeScript binding 型別 |
| `aigo dev` | `[script]` `[-c <MANIFEST>...]` `[-e <ENV>]` `[--cwd <DIR>]` `[--listen 127.0.0.1:8787 \| --ip/--host <IP> --port <PORT>]` `[--state-dir .aigo]` `[--print-config]` `[--json[=true\|false]]` `[--test-scheduled[=true\|false]]` | 本機執行單一或多 Worker 與模擬有狀態 Bindings（`--port 0` 自動選空埠；`--print-config` 與 `--json` 互斥） |
| `aigo d1 execute` | `<DATABASE>` `(--command <SQL> \| --file <PATH>)` `[-c wrangler.toml]` `[-e <ENV>]` `[--state-dir .aigo]` `[--local \| --remote]` `[--dry-run]` `[--json]` | 對本機或遠端 (`--remote`) D1 執行批次 SQL |
| `aigo d1 migrations list` | `<DATABASE>` `[-c wrangler.toml]` `[-e <ENV>]` `[--state-dir .aigo]` `[--local \| --remote]` `[--json]` | **唯讀**：列出待套用之 D1 SQL migrations |
| `aigo d1 migrations apply` | `<DATABASE>` `[-c wrangler.toml]` `[-e <ENV>]` `[--state-dir .aigo]` `[--local \| --remote]` `[--dry-run]` `[--json]` | 套用 `migrations/*.sql`（加 `--dry-run` 僅檢查不執行） |
| `aigo migrate prepare` | `[--exporter <PATH> \| --live]` `[-c ...]` `[-e ...]` `[--cwd <DIR>]` `[--dry-run]` `[--json]` | 列出可遷移之 D1 / DO、產生 DO 匯出模組或準備線上遷移包裝 |
| `aigo migrate d1` | `<DATABASE>` `(--file <SQL> \| --cloudflare \| --prepare \| --url <ORIGIN> [--cloudflare] [--recover])` `[-c ...]` `[-e ...]` `[--cwd <DIR>]` `[--local \| --remote]` `[--dry-run]` `[--json]` | 離線匯入 SQL / Cloudflare D1，或凍結寫入並線上切換至目標 Worker |
| `aigo migrate backfill` | `[BINDING]` `[--file <JSONL>]` `[--url <DEST>]` `[--concurrency 8]` `[-c ...]` `[-e ...]` `[--cwd <DIR>]` `[--local \| --remote]` `[--dry-run]` `[--json]` | 從 JSONL 離線匯入 SQLite Durable Objects，或掃描並喚醒遠端物件 |

### 專案、部署、Git 與連接埠管理

| 命令 | 主要參數 | 互斥與注意事項 |
| --- | --- | --- |
| `aigo projects list` | `[--json]` | **唯讀**。列出可見專案。將第一欄或 JSON 的 `id` 填入 `--project`。 |
| `aigo delete` | `<KIND> <NAME> --project <P> [--apply]` | `worker`、`service`、`database` 或 `cron_job`。預設只預覽，取得明確同意後加上 `--apply` 才會重新規劃並刪除。 |
| `aigo deploy`（Worker 模式） | `--project <P>` `[-c wrangler.toml...]` `[--env <E>]` `[--replicas <N>]` `[--route-host <HOST>]` `[--access-gated]` `[--bundle \| --no-bundle]` `[--secret <KEY_NAME>...]` | **立即 plan + apply**。不可傳 `--image`；重複 `-c` 多 Worker 時不可用 `--env` 或 `--no-bundle` |
| `aigo deploy --dry-run` | `--dry-run` `[--outdir .aigo/deploy]` `[-c wrangler.toml...]` `[--env <E>]` `[--port 8080]` `[--secret <KEY_NAME>...]` | **純本機匯出 Worker Docker 目錄**。免 `--project`；與 `--service`、`--compose`、`--blueprint`、`--export-blueprint`、`--git-*` 互斥 |
| `aigo deploy`（Service 模式） | `--project <P>` `--service <SVC>` `[--image <IMG>]` `[--port 8080]` `[--replicas <N>]` `[--route-host <HOST>]` `[--access-gated]` `[--secret <KEY_NAME>...]` `[--git-url <URL>]` `[--git-revision <REV>]` `[--build-backend railpack\|buildkit\|agent]` `[--dockerfile <PATH>]` | **立即 plan + apply**。省略 `--replicas` 重新部署時保留現有副本數 |
| `aigo deploy`（Compose / Blueprint） | `--project <P>` `(--compose <PATH> [--env-file <F>...] [--no-managed-db <SVC>...] \| --blueprint <PATH> \| --export-blueprint)` | `--export-blueprint` 為**唯讀**匯出 `aigo.toml`；其餘兩者**立即 plan + apply** |
| `aigo up` | `[DIR=.]` `--project <P>` `--service <SVC>` `[--port 8080]` `[--dockerfile <PATH>]` `[--context-dir <DIR>]` `[--route-host <HOST>]` `[--access-gated]` | **立即上傳目錄、排入叢集建置並部署 Container Service** |
| `aigo git deploy-keys` | `list --project <P>` / `create --project <P> --label <L> [--host <H>] [--port <N>] [--known-hosts <K>]` / `delete --project <P> --key-id <ID>` | 管理釘選 `known_hosts` 之專案 Ed25519 SSH Deploy Keys |
| `aigo git webhooks` | `list --project <P>` / `create --project <P> --provider github\|gitlab [--secret <S> \| --secret-env <ENV>] [--branch-filter <B>]` / `delete --project <P> --webhook-id <ID>` | 管理 GitHub / GitLab Push Webhook（建議用 `--secret-env` 避免明文留在 shell history） |
| `aigo git builds` / `rebuild` / `deploy-build` / `auto-deploy` | `builds --project <P> --service <S>` / `rebuild --project <P> --service <S> [--revision <R>]` / `deploy-build --project <P> --service <S> --build <ID>` / `auto-deploy --project <P> --service <S> --enabled <true\|false>` | 查詢建置清單（唯讀）、手動觸發重建、回滾／套用既有成功 Build、開關自動部署 |
| `aigo ports` | `list --project <P>` / `open --project <P> --service <S> --port <N> [--protocol tcp\|udp] [--step-up] [--no-browser]` / `close ...` | `open` 與 `close` 皆為**寫入且需 AAL3 驗證** |

### 觀測、連線、帳務、市集、目錄與叢集維運

| 命令 | 主要參數 | 性質 |
| --- | --- | --- |
| `aigo logs` | `--project <P>` `(--service <NAME> \| --pod <POD>)` `[--container <C>]` `[--previous]` `[--timestamps]` `[--tail 100]` `[-f/--follow]` | **唯讀**：查詢或即時追蹤服務、Worker、資料庫或 Pod 日誌 |
| `aigo connect` | `--project <P>` `(--target <NAME> \| --pod <POD>)` `[--port <N>]` `[--listen <IP:PORT>]` `[--step-up]` `[--no-browser]` | **需 AAL3**：建立連往內部資料庫或服務的安全本機通道 |
| `aigo doctor` | `[-c <MANIFEST>... [-e <ENV>]]` `[--kubeconfig <PATH>]` `[--context <CTX>]` `[--namespace aigo-system]` `[--output text\|json \| --json]` `[--timeout-secs 10]` | **唯讀**。有 `-c` 時檢查本機 Worker 打包。無 `-c` 時檢查控制面，未指定 context 也可能使用預設的 Kubernetes 連線。 |
| `aigo ui` | `[--context <CTX>]` `[--kubeconfig <PATH>]` `[--offline/--demo]` `[--demo-tenant-plan free\|...]` `[--seed-demo[=true\|false]]` `[--listen 127.0.0.1:8080]` `[--no-browser]` `[--state-dir <DIR>]` `[--database-url <URL>]` | 啟動本機內嵌 Web Console（`--offline` 與真實叢集參數互斥） |
| `aigo billing` | `status` / `set-cap (--usd <AMOUNT> \| --unlimited)` | `status` 唯讀；`set-cap` **需 AAL3** 修改月度硬性花費上限 |
| `aigo marketplace` | `list` / `install-addon --project <P> --addon <ID> [--plan starter]` / `publish --id <ID> --name <N> --blueprint <PATH> [--category blueprint] [--description <D>] [--price-usd 0] [--public]` | 瀏覽市集、安裝受管 Add-on（自動注入加密 Secret）或發布 Blueprint 範本 |
| `aigo templates` | `list [--bundle <PATH>] [--json]` / `export <TEMPLATE> --project <P> [--domain <D>] [--cluster-issuer <CI>] [--set key=val...] [--format yaml\|json] [--bundle <PATH>]` | **唯讀匯出** Catalog v3 應用範本（套用須用 `kubectl apply --server-side --field-manager aigo-catalog`） |
| `aigo components` | `list [--capability <CAP>] [--bundle <PATH>] [--json]` / `export <COMP...> [--format helmchart\|helm\|flux\|argocd] [--namespace aigo-system] [--bundle <PATH>]` | **唯讀匯出** 叢集基礎設施元件（套用須用 `kubectl apply --server-side --field-manager aigo`） |
| `aigo install` | `[--distribution k3s\|rke2\|existing]` `[--domain aigo.local]` `[--tenant default]` `[--output-dir ./aigo-install]` `[--dry-run]` `[--dns-provider <P> --acme-email <E> ... \| --tls-wildcard-secret-name <S> \| --self-signed-tls \| --no-wildcard-tls]` `[--s3-*]` `[--rotate-secrets]` | 產生地端自架安裝包與腳本（先跑 `--dry-run` 預覽） |
| `aigo boot` | `[--prepare-ami]` `[--bootstrap-config /etc/aigo/bootstrap.json]` `[--dry-run]` `[--timeout-secs 300]` ... | 託管專機版（ManagedDedicated）節點開機自動化與 AMI 預備 |
| `aigo agent-usage-manifest` | `[--namespace aigo-system]` | **唯讀**：列印叢集內 `aigo-agent` 用量服務、NetworkPolicy 與 RBAC YAML |
| `aigo skills` | `list [--json]` / `show <NAME>` | **唯讀**：列出或輸出 `aigo` 二進位檔內嵌的官方維運技能（`aigo`、`aigo-install`） |
| `aigo update` | `--api-url <URL>` | 以指定部署提供的版本替換目前的 CLI 執行檔。先確認目標與使用者同意。技能庫由原安裝工具更新。 |

# 下載與部署 Worker

## 適用條件

使用 `wrangler.toml` 或 `wrangler.jsonc` 的 Worker 由平台執行，不能指定 `--image`。遠端操作先[確認控制面與身分](../SKILL.md#確認控制面與身分)，核對專案 ID、Worker 名稱、來源與路由。純本機檢查不需登入。

## 選擇操作

| 目的 | 使用方式 | 停止條件 |
| --- | --- | --- |
| 取回已部署檔案 | `aigo pull` | 需要個人帳號的專案 View、Deploy、ReadSecret 權限和 Passkey 升階驗證。等部署完成才下載。 |
| 檢查型別與靜態打包 | [本機開發](./local-development.md) | 只需檢查時，停在 `aigo types --check` 和 `aigo doctor -c wrangler.toml --json`。 |
| 匯出本機 Docker 建置目錄 | `aigo deploy --dry-run` | 會執行專案建置命令。先審查腳本，使用新的或空的輸出目錄。 |
| 部署一個 Worker 或一組互信 Worker | `aigo deploy` 搭配原始設定檔 | 會建置、上傳並套用。先說明變更且取得同意，CI 另讀 [CI/CD](./ci-cd.md)。 |

## 設定與影響

- **下載**會寫入部署包中的檔案和目前的 `wrangler.toml`，不執行程式。兩者可獨立更新。若包內只有建置成品，需向原專案取得未上傳的原始碼。平台只提供 Secret 鍵名，分享或執行前仍要檢查檔案是否含有寫死的敏感值。
- **多 Worker 群組**下載時保留所有已部署檔案。合併後的設定無法還原原始服務綁定，直接部署或匯出會在建置前停止。回到原始專案，先指定主 Worker，再依序列出每個相依 Worker 的設定檔。第一個 `-c` 決定部署名稱與預設路由，群組不可搭配 `--env` 或 `--no-bundle`。
- **既有副本**省略 `--replicas` 時保留。核對設定檔中的路由和存取限制。指定 `--route-host` 時，需要登入的路由要同時加 `--access-gated`。
- **執行時機密**只傳同專案既有鍵名，勿傳 `KEY=VALUE`。下表只適用於 Worker。先用 `aigo help deploy` 確認所用版本支援所需選項。

| 目標 | Worker 部署參數 | 結果 |
| --- | --- | --- |
| 保留現有參照 | 省略兩種參數 | 維持既有鍵名 |
| 在 `API_KEY` 之外加入 `SIGNING_KEY` | `--secret API_KEY --secret SIGNING_KEY` | 整份替換為這兩個鍵。只列新鍵會移除舊參照。 |
| 明確移除所有參照 | `--clear-secret-refs` | 清空這個 Worker 的參照，不刪除專案 Secret。不可同時用 `--secret`。 |

## 執行步驟

### 下載線上版本

由本人完成 `aigo auth step-up` 後執行。預設下載到目前目錄下與 Worker 同名的新資料夾。目的地已存在時改選新路徑。

```sh
aigo pull --project shop --worker inventory --outdir ./inventory-copy
```

### 檢查與匯出

```sh
aigo types -c wrangler.toml --check
aigo doctor -c wrangler.toml --json
```

只有需要獨立 Docker 建置目錄時才執行以下命令。它不連控制面，無法預覽遠端差異。

```sh
aigo deploy --dry-run --outdir ./docker-out -c wrangler.toml
```

### 套用核准的部署

單一 Worker 與群組擇一。下面的單一 Worker 範例會設定需登入的路由，並保留現有 Secret 參照。

```sh
aigo deploy --project shop -c wrangler.toml --route-host shop.example.com --access-gated
aigo deploy --project edge -c gateway/wrangler.toml -c auth/wrangler.jsonc
```

## 成功判定

- 下載後核對檔案、設定與鍵名。匯出後核對輸出目錄。兩者都沒有部署。
- 直接部署時 CLI 最多追蹤 10 秒。核對收據中的 `rollout.bundle_sha256` 和 `rollout.status`。`live` 表示新版副本已更新並就緒。再驗證應用回應、路由和登入限制。

## 失敗處理

- 下載被拒時核對個人身分、專案權限及升階狀態。若已寫入部分檔案，保留現場並先檢查輸出目錄。
- 設定、型別或打包檢查失敗時先修正來源。不要以移除相依 Worker 或停用打包來繞過錯誤。
- `progressing` 時繼續觀察，`unknown` 時讀取部署和事件。`paused`、`scaled_to_zero`、`stuck` 時先查期望狀態及原因。上傳或套用結果不明時，先查部署收據、[日誌](./operations.md)和現況，再決定是否需要新的部署。

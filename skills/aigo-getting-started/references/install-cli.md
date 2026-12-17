# 在工作環境安裝 v2 CLI

## 選擇執行環境

| 電腦 | 執行位置 |
| --- | --- |
| Linux x86_64 或 arm64 | 使用目前的 Linux shell。 |
| Apple Silicon Mac | 使用 arm64 終端機。`uname -m` 若顯示 `x86_64`，先確認是否透過 Rosetta 執行。 |
| Windows | 在 PowerShell 用 `wsl --status` 和 `wsl --list --verbose` 確認有可用的 Linux 發行版。進入該發行版後再執行安裝、登入和專案指令。 |
| Intel Mac 或公司禁止 WSL | 請使用者選擇可用的 Linux 環境或聯絡 IT，先停止本機安裝。 |

啟用 WSL 可能需要系統管理員權限和重新開機，由本人或 IT 處理。登入狀態保存在執行 CLI 的環境內。新專案可放在 WSL 的 `~/projects`，既有專案需要搬動或複製時先徵得同意。登入不需要 Node.js。做 Worker 本機開發或打包前，再用 `node --version` 確認有 Node.js 22.16 以上。

## 避免覆蓋同名工具

先用 `command -v aigo` 和 `aigo skills list --json` 檢查現有執行檔。若已有可用的 v2，直接使用它。若不支援 `skills`，先找已安裝的 v2，勿用不明版本執行 `aigo update`。

安裝器預設會寫入 `~/.local/bin/aigo`，也可能修改 shell 啟動檔。先確認使用者是否要保留現有 CLI，告知預定位置和可能的變動。

## 從已確認的租戶取得安裝器

沿用主流程匯出的 `AIGO_API_URL`。逐步執行，確認兩次查詢都回 HTTP 200。`/cli/latest` 應回傳 `X.Y.Z` 版號，`/install` 應提供安裝腳本。任一步失敗就停下。

```sh
curl -qfsS -w '\nHTTP %{http_code}\n' "$AIGO_API_URL/cli/latest"
installer=$(mktemp)
curl -qfsS -w 'HTTP %{http_code}\n' "$AIGO_API_URL/install" -o "$installer"
cat "$installer"
```

如果拿到網頁、重新導向、403、404 或非預期腳本，先向部署管理員確認下載位置。不要把回應直接交給 shell。確認來源、內容及目的目錄後，向使用者展示所選命令，取得同意才安裝。以下兩種方式只選一種。

已有舊版或要保留預設路徑時，選一個空目錄並保持 PATH 不變。後續用完整路徑呼叫這支 CLI。

```sh
AIGO_INSTALL_DIR="$HOME/.local/opt/aigo-v2/bin" AIGO_NO_MODIFY_PATH=1 sh "$installer" --api-url "$AIGO_API_URL"
"$HOME/.local/opt/aigo-v2/bin/aigo" skills list --json
```

確認預設位置可用時，使用部署提供的預設安裝方式。

```sh
sh "$installer" --api-url "$AIGO_API_URL"
"$HOME/.local/bin/aigo" skills list --json
```

下載或校驗失敗時，回報失敗步驟、狀態碼和目標平台，請部署管理員確認該版安裝包。不要改用其他來源或重複嘗試。仍可先請本人確認帳號能否使用密碼登入。

結束時只清理本次下載的暫存腳本。成功後在實際工作的 shell 再查一次路徑和技能清單，核對安裝器選取的版本與部署版號。若 shell 仍指向舊版，沿用 v2 完整路徑。

# 在 macOS 或 Linux 安裝 v2 CLI

支援 Apple Silicon Mac、Linux x86_64 和 Linux arm64。若 Apple Silicon 上的 `uname -m` 顯示 `x86_64`，請切換到原生 arm64 終端機。Intel Mac 不提供安裝包。Windows x64 請用 [PowerShell](./install-windows.md)。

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

下載或校驗失敗時，回報失敗步驟、狀態碼和目標平台，請部署管理員確認該版安裝包。不要改用其他來源或重複嘗試。

結束時只清理本次下載的暫存腳本。成功後在實際工作的 shell 再查一次路徑和技能清單，核對安裝器選取的版本與部署版號。若 shell 仍指向舊版，沿用 v2 完整路徑。
